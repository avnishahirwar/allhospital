(() => {
  "use strict";

  const show = (node, message, state) => {
    if (!node) return;
    node.textContent = message;
    node.dataset.state = state || "";
  };

  async function postJson(path, payload) {
    const response = await fetch(path, {
      method: "POST",
      headers: { "Content-Type": "application/json", "Accept": "application/json" },
      credentials: "same-origin",
      cache: "no-store",
      body: JSON.stringify(payload)
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok || result.ok !== true) {
      const error = new Error(result.error || "Request failed.");
      error.code = result.code || "";
      throw error;
    }
    return result;
  }

  function loadRazorpay() {
    if (window.Razorpay) return Promise.resolve();
    return new Promise((resolve, reject) => {
      const existing = document.querySelector('script[data-razorpay-checkout]');
      if (existing) {
        existing.addEventListener("load", resolve, { once: true });
        existing.addEventListener("error", () => reject(new Error("Secure checkout could not load. Please try again.")), { once: true });
        return;
      }
      const script = document.createElement("script");
      script.src = "https://checkout.razorpay.com/v1/checkout.js";
      script.async = true;
      script.dataset.razorpayCheckout = "true";
      script.onload = resolve;
      script.onerror = () => reject(new Error("Secure checkout could not load. Please check your connection and retry."));
      document.head.appendChild(script);
    });
  }

  async function fetchCustomerStatus(referenceCode, email) {
    return postJson("/api/request-status", { referenceCode, email });
  }

  async function waitForPayment(referenceCode, email, attempts = 10) {
    for (let i = 0; i < attempts; i++) {
      const status = await fetchCustomerStatus(referenceCode, email);
      if (status.paymentStatus === "paid") return status;
      await new Promise(resolve => window.setTimeout(resolve, 1500));
    }
    return fetchCustomerStatus(referenceCode, email);
  }

  async function openCheckout(requestId, email, output, recurringConsent = false) {
    const checkout = await postJson("/api/checkout/start", { requestId, email, recurringConsent });
    if (checkout.mode === "test") {
      show(output, "Razorpay TEST MODE: use test payment details only. No real money will be collected.", "warning");
    }
    await loadRazorpay();

    return new Promise((resolve, reject) => {
      let completed = false;
      const options = {
        key: checkout.keyId,
        name: checkout.name || "AllHospital",
        description: checkout.description || "AllHospital digital-presence service",
        currency: checkout.currency || "INR",
        prefill: checkout.prefill || {},
        notes: { allhospital_request_id: requestId },
        theme: { color: "#087e83" },
        modal: {
          ondismiss: () => {
            if (!completed) reject(new Error("Checkout was closed. Your request is saved; use the same reference to retry payment."));
          },
          confirm_close: true
        },
        handler: async response => {
          try {
            const verified = await postJson("/api/checkout/verify", {
              requestId,
              email,
              razorpay_payment_id: response.razorpay_payment_id,
              razorpay_order_id: response.razorpay_order_id,
              razorpay_subscription_id: response.razorpay_subscription_id,
              razorpay_signature: response.razorpay_signature
            });
            const status = await waitForPayment(requestId, email);
            completed = true;
            if (status.paymentStatus === "paid") {
              resolve({ verified, status });
            } else {
              resolve({ verified, status, pending: true });
            }
          } catch (error) {
            reject(error);
          }
        }
      };

      if (checkout.checkoutType === "order") {
        options.order_id = checkout.orderId;
        options.amount = checkout.amount;
      } else if (checkout.checkoutType === "subscription") {
        options.subscription_id = checkout.subscriptionId;
      } else {
        reject(new Error("Unsupported checkout type."));
        return;
      }

      const razorpay = new window.Razorpay(options);
      razorpay.on("payment.failed", response => {
        const description = response?.error?.description || "Payment was not completed.";
        show(output, description + " Your request remains saved; you can retry checkout using the same reference.", "error");
      });
      razorpay.open();
    });
  }

  const forms = document.querySelectorAll("[data-public-request-form]");
  const retryPanel = document.getElementById("paymentRetryPanel");
  const retryReference = document.getElementById("paymentRetryReference");
  const retryEmail = document.getElementById("paymentRetryEmail");
  const retryOutput = document.getElementById("paymentRetryStatus");
  const retryButton = document.getElementById("paymentRetryButton");

  function showRetry(requestId, email, billingCycle = "one_time") {
    if (!retryPanel || !retryReference || !retryEmail) return;
    retryReference.value = requestId;
    retryEmail.value = email;
    const recurring = ["monthly", "yearly"].includes(billingCycle);
    const consentLabel = document.getElementById("paymentRetryRecurringConsentLabel");
    const consentBox = document.getElementById("paymentRetryRecurringConsent");
    if (consentLabel) consentLabel.hidden = !recurring;
    if (consentBox) { consentBox.required = recurring; consentBox.checked = false; }
    retryPanel.hidden = false;
  }

  async function retryCheckout(requestId, email, output, button, alreadyConsented = false, billingCycle = "one_time") {
    show(output, "Preparing secure checkout…", "");
    const recurring = ["monthly", "yearly"].includes(billingCycle);
    const retryConsent = document.getElementById("paymentRetryRecurringConsent");
    const recurringConsent = alreadyConsented || (recurring && retryConsent?.checked === true);
    if (recurring && !recurringConsent) {
      show(output, "Please accept the recurring billing terms before opening a monthly/yearly mandate.", "error");
      return;
    }
    if (button) { button.disabled = true; button.textContent = "Opening checkout…"; }
    try {
      const result = await openCheckout(requestId, email, output, recurringConsent);
      if (result.status.paymentStatus === "paid") {
        show(output, "Payment confirmed and service order activated. The AllHospital operations team will now deliver the agreed managed service. Request reference: " + requestId +
          (result.status.subscription?.referenceCode ? " · Subscription: " + result.status.subscription.referenceCode : ""), "success");
        if (retryPanel) retryPanel.hidden = true;
      } else {
        show(output, "Razorpay has received the checkout authorisation. Service activation is waiting for its captured-payment confirmation. Keep this reference: " + requestId, "warning");
      }
    } catch (error) {
      const message = error.code === "PAYMENTS_NOT_CONFIGURED"
        ? "Your request is saved, but online checkout is not enabled yet. No payment was taken. Keep request reference " + requestId + " and do not pay using an unverified link."
        : (error.message || "Checkout could not be completed. Do not pay again until you check the status. Request reference: " + requestId);
      show(output, message + (error.code === "PAYMENTS_NOT_CONFIGURED" ? "" : " Request reference: " + requestId), "error");
    } finally {
      if (button) { button.disabled = false; button.textContent = "Pay / retry payment"; }
    }
  }

  for (const form of forms) {
    const status = form.querySelector(".form-status");
    const submit = form.querySelector('button[type="submit"]');
    const billingCycle = form.querySelector('[name="billingCycle"]');
    const currency = form.querySelector('[name="currency"]');
    const recurringConsent = form.querySelector('[name="recurringConsent"]');

    const updateConsent = () => {
      if (!recurringConsent || !billingCycle) return;
      const recurring = ["monthly", "yearly"].includes(billingCycle.value);
      recurringConsent.required = recurring;
      const label = recurringConsent.closest("label");
      if (label) label.classList.toggle("is-required", recurring);
    };
    billingCycle?.addEventListener("change", updateConsent);
    currency?.addEventListener("change", updateConsent);
    updateConsent();

    for (const button of document.querySelectorAll("[data-plan]")) {
      button.addEventListener("click", () => {
        const plan = form.querySelector('[name="planCode"]');
        const cycle = form.querySelector('[name="billingCycle"]');
        if (plan) plan.value = button.dataset.plan || plan.value;
        if (cycle) cycle.value = button.dataset.cycle || cycle.value;
        updateConsent();
        form.scrollIntoView({ behavior: "smooth", block: "start" });
        if (plan) plan.focus({ preventScroll: true });
      });
    }

    form.addEventListener("submit", async event => {
      event.preventDefault();
      show(status, "", "");
      if (!form.reportValidity()) return;

      const data = Object.fromEntries(new FormData(form).entries());
      data.consent = form.querySelector('[name="consent"]')?.checked === true;
      data.recurringConsent = recurringConsent?.checked === true;
      if (submit) { submit.disabled = true; submit.textContent = "Saving request…"; }

      try {
        const created = await postJson("/api/public-requests", data);
        if (data.requestType !== "subscription") {
          form.reset();
          show(status, "Request received. Reference: " + created.requestId + ".", "success");
          return;
        }

        const email = String(data.email || "").trim().toLowerCase();
        form.reset();
        if (data.currency !== "INR" || String(data.country || "").trim().toLowerCase() !== "india") {
          show(status, "Your request is saved. Online checkout is currently available only for India/INR. The AllHospital team will review your international quotation request. Reference: " + created.requestId, "success");
          return;
        }
        showRetry(created.requestId, email, data.billingCycle);
        show(status, "Request saved. Reference: " + created.requestId + ". Opening secure Razorpay checkout…", "success");
        await retryCheckout(created.requestId, email, status, submit, data.recurringConsent === true, data.billingCycle);
      } catch (error) {
        show(status, error.message || "We could not submit the request. Please try again.", "error");
      } finally {
        if (submit) {
          submit.disabled = false;
          submit.textContent = form.querySelector('[name="requestType"]')?.value === "subscription"
            ? "Continue to secure payment"
            : "Submit request";
        }
      }
    });
  }

  const retryForm = document.getElementById("paymentRetryForm");
  retryForm?.addEventListener("submit", async event => {
    event.preventDefault();
    if (!retryForm.reportValidity()) return;
    const reference = String(retryReference?.value || "").trim();
    const email = String(retryEmail?.value || "").trim().toLowerCase();
    if (!reference || !email) return;
    try {
      const status = await fetchCustomerStatus(reference, email);
      await retryCheckout(reference, email, retryOutput, retryButton, false, status.billingCycle || "one_time");
    } catch (error) {
      show(retryOutput, error.message || "Could not verify the request reference.", "error");
    }
  });

  const statusForm = document.getElementById("requestStatusForm");
  const statusOutput = document.getElementById("requestStatusMessage");
  statusForm?.addEventListener("submit", async event => {
    event.preventDefault();
    statusOutput.textContent = "";
    if (!statusForm.reportValidity()) return;
    const value = Object.fromEntries(new FormData(statusForm).entries());
    const button = statusForm.querySelector("button[type=submit]");
    if (button) { button.disabled = true; button.textContent = "Checking…"; }
    try {
      const result = await fetchCustomerStatus(value.referenceCode, value.email);
      let message = "";
      if (result.type === "request") {
        message = "Request: " + result.requestStatus + " · Payment: " + result.paymentStatus + ".";
        if (result.planCode) message += " Plan: " + result.planCode + ".";
        if (result.amount !== null && result.amount !== undefined) message += " Amount: " + result.currency + " " + Number(result.amount).toLocaleString() + ".";
        if (result.paymentOrder) message += " Gateway: " + result.paymentOrder.gateway + " (" + result.paymentOrder.status + ", " + result.paymentOrder.mode + ").";
        if (result.subscription) message += " Subscription: " + result.subscription.referenceCode + " · " + result.subscription.status + " · Paid through: " + (result.subscription.paidThrough || "pending") + ".";
        if (result.paymentHistory?.length) message += " Confirmed captured payments: " + result.paymentHistory.length + " · Latest payment ID: " + result.paymentHistory[0].provider_payment_id + ".";
        if (result.paymentStatus !== "paid") message += " Payment is not yet confirmed; your managed service order is not active.";
      } else if (result.type === "cancellation") {
        message = "Cancellation request: " + result.status + " · Subscription: " + result.subscriptionCode + ".";
      } else if (result.type === "privacy") {
        message = "Privacy request: " + result.status + " · Type: " + result.requestType + ".";
      }
      show(statusOutput, message || "Request received.", "success");
      if (result.type === "request" && result.paymentStatus !== "paid" && result.requestType === "subscription") {
        showRetry(value.referenceCode, value.email, result.billingCycle || "one_time");
      }
    } catch (error) {
      show(statusOutput, error.message || "Could not find that request.", "error");
    } finally {
      if (button) { button.disabled = false; button.textContent = "Check status"; }
    }
  });

  const cancellationForm = document.getElementById("cancellationForm");
  const cancellationOutput = document.getElementById("cancellationStatus");
  cancellationForm?.addEventListener("submit", async event => {
    event.preventDefault();
    cancellationOutput.textContent = "";
    if (!cancellationForm.reportValidity()) return;
    const value = Object.fromEntries(new FormData(cancellationForm).entries());
    const button = cancellationForm.querySelector("button[type=submit]");
    if (button) { button.disabled = true; button.textContent = "Submitting…"; }
    try {
      const result = await postJson("/api/cancel-subscription", {
        subscriptionCode:value.subscriptionCode, email:value.email, reason:value.reason,
        consent:cancellationForm.querySelector("[name=consent]")?.checked === true
      });
      cancellationForm.reset();
      show(cancellationOutput, result.message + " Reference: " + result.referenceCode + ".", "success");
    } catch (error) {
      show(cancellationOutput, error.message || "Could not submit cancellation.", "error");
    } finally {
      if (button) { button.disabled = false; button.textContent = "Submit cancellation request"; }
    }
  });

  const privacyForm = document.getElementById("privacyRequestForm");
  const privacyOutput = document.getElementById("privacyRequestStatus");
  privacyForm?.addEventListener("submit", async event => {
    event.preventDefault();
    privacyOutput.textContent = "";
    if (!privacyForm.reportValidity()) return;
    const value = Object.fromEntries(new FormData(privacyForm).entries());
    const button = privacyForm.querySelector("button[type=submit]");
    if (button) { button.disabled = true; button.textContent = "Submitting…"; }
    try {
      const result = await postJson("/api/privacy-request", {email:value.email,requestType:value.requestType,details:value.details});
      privacyForm.reset();
      show(privacyOutput, result.message + " Reference: " + result.referenceCode + ".", "success");
    } catch (error) {
      show(privacyOutput, error.message || "Could not submit privacy request.", "error");
    } finally {
      if (button) { button.disabled = false; button.textContent = "Submit privacy request"; }
    }
  });
})();

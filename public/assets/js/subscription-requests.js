(() => {
  const forms = document.querySelectorAll("[data-public-request-form]");
  if (!forms.length) return;

  const api = "/api/subscriptions";
  let checkout = { enabled: false, mode: "sandbox" };
  const show = (node, text, state) => {
    if (!node) return;
    node.textContent = text;
    node.dataset.state = state || "";
  };
  const notice = document.getElementById("subscriptionCheckoutState");

  async function loadPlans() {
    try {
      const response = await fetch(api + "/plans", {
        headers: { "Accept": "application/json" },
        credentials: "same-origin"
      });
      if (!response.ok) throw new Error("Plans unavailable");
      const data = await response.json();
      checkout = { enabled: data.checkoutEnabled === true, mode: data.mode || "sandbox" };
      show(
        notice,
        checkout.enabled
          ? "Online monthly checkout is ready. You must approve the recurring mandate in your UPI app, card or bank flow before scheduled collections can occur."
          : "Online monthly checkout is awaiting merchant activation. You can still submit a plan request and receive an invoice; no payment or automatic debit will be created here.",
        checkout.enabled ? "ready" : "pending"
      );
    } catch {
      checkout = { enabled: false, mode: "sandbox" };
      show(notice, "Online checkout is unavailable. Send a plan request for an invoice; no payment will be taken here.", "pending");
    }
  }

  async function loadCashfree(mode) {
    if (!window.Cashfree) {
      await new Promise((resolve, reject) => {
        const script = document.createElement("script");
        script.src = "https://sdk.cashfree.com/js/v3/cashfree.js";
        script.async = true;
        script.onload = resolve;
        script.onerror = () => reject(new Error("Unable to load secure checkout."));
        document.head.appendChild(script);
      });
    }
    if (!window.Cashfree) throw new Error("Secure checkout could not be initialised.");
    return window.Cashfree({ mode });
  }

  async function startCheckout(data, status) {
    const planMap = {
      presence_care: "presence_month",
      website_directory_care: "website_month"
    };
    const planCode = planMap[data.planCode];
    if (!checkout.enabled || !planCode || data.billingCycle !== "monthly" || data.currency !== "INR") return false;

    show(status, "Creating a secure subscription session…", "pending");
    const response = await fetch(api + "/create", {
      method: "POST",
      headers: { "Content-Type": "application/json", "Accept": "application/json" },
      body: JSON.stringify({
        planCode,
        businessName: data.organizationName,
        customerName: data.contactName,
        customerEmail: data.email,
        customerPhone: data.phone,
        consent: data.consent === true
      }),
      credentials: "same-origin"
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok || !result.subscriptionSessionId || !result.manageToken) {
      throw new Error(result.error || "Subscription checkout session could not be created.");
    }
    try {
      localStorage.setItem("allhospital:subscription-token:" + result.subscriptionId, result.manageToken);
    } catch {
      throw new Error("Allow browser storage before starting checkout; it is used for private subscription management.");
    }
    const cashfree = await loadCashfree(result.mode || checkout.mode);
    show(status, "Opening secure checkout. Review the plan and billing interval before approving the recurring mandate.", "pending");
    await cashfree.subscriptionsCheckout({
      subsSessionId: result.subscriptionSessionId,
      redirectTarget: "_self"
    });
    return true;
  }

  for (const form of forms) {
    const status = form.querySelector(".form-status");
    const submit = form.querySelector('button[type="submit"]');

    for (const button of document.querySelectorAll("[data-plan]")) {
      button.addEventListener("click", () => {
        const plan = form.querySelector('[name="planCode"]');
        const cycle = form.querySelector('[name="billingCycle"]');
        if (plan) plan.value = button.dataset.plan || plan.value;
        if (cycle) cycle.value = button.dataset.cycle || cycle.value;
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
      if (submit) {
        submit.disabled = true;
        submit.textContent = "Submitting…";
      }

      try {
        if (data.requestType === "subscription") {
          await loadPlans();
          const started = await startCheckout(data, status);
          if (started) return;
        }
        const response = await fetch("/api/public-requests", {
          method: "POST",
          headers: { "Content-Type": "application/json", "Accept": "application/json" },
          body: JSON.stringify(data),
          credentials: "same-origin"
        });
        const result = await response.json().catch(() => ({}));
        if (!response.ok || result.ok !== true) {
          throw new Error(result.error || "We could not submit your request. Please try again.");
        }
        form.reset();
        show(
          status,
          "Request received. Reference: " + result.requestId + ". No payment has been taken. The team will review it and issue an invoice if the scope is accepted.",
          "success"
        );
      } catch (error) {
        show(status, error instanceof Error ? error.message : "Submission failed. Check for a pending mandate before retrying.", "error");
      } finally {
        if (submit) {
          submit.disabled = false;
          submit.textContent = form.querySelector('[name="requestType"]')?.value === "subscription"
            ? "Send plan request / continue"
            : "Submit claim / correction request";
        }
      }
    });
  }

  loadPlans();
})();
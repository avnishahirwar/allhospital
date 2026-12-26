(() => {
  const forms = document.querySelectorAll("[data-public-request-form]");
  if (!forms.length) return;
  const show = (node, message, state) => {
    if (!node) return;
    node.textContent = message;
    node.dataset.state = state || "";
  };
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
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      show(status, "", "");
      if (!form.reportValidity()) return;
      const tokenField = form.querySelector('[name="cf-turnstile-response"]');
      const turnstileToken = tokenField ? tokenField.value : "";
      const data = Object.fromEntries(new FormData(form).entries());
      data.consent = form.querySelector('[name="consent"]')?.checked === true;
      data.turnstileToken = turnstileToken;
      delete data["cf-turnstile-response"];
      if (submit) { submit.disabled = true; submit.textContent = "Submitting…"; }
      try {
        const response = await fetch("/api/public-requests", {
          method: "POST",
          headers: { "Content-Type": "application/json", "Accept": "application/json" },
          body: JSON.stringify(data),
          credentials: "same-origin"
        });
        const result = await response.json().catch(() => ({}));
        if (!response.ok || result.ok !== true) throw new Error(result.error || "We could not submit your request. Please try again.");
        form.reset();
        show(status, "Request received. Reference: " + result.requestId + ". No payment has been taken. We will review the request and send an invoice only if the scope is accepted.", "success");
      } catch (error) {
        show(status, error instanceof Error ? error.message : "Submission failed. Please try again.", "error");
      } finally {
        if (submit) {
          submit.disabled = false;
          submit.textContent = form.querySelector('[name="requestType"]')?.value === "subscription" ? "Send plan request" : "Submit claim / correction request";
        }
      }
    });
  }

async function postJson(path, payload) {
  const response = await fetch(path, {
    method: "POST",
    headers: { "Content-Type": "application/json", "Accept": "application/json" },
    credentials: "same-origin",
    body: JSON.stringify(payload)
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok || result.ok !== true) throw new Error(result.error || "Request failed.");
  return result;
}
const statusForm = document.getElementById("requestStatusForm");
const statusOutput = document.getElementById("requestStatusMessage");
statusForm?.addEventListener("submit", async event => {
  event.preventDefault();
  statusOutput.textContent = "";
  if (!statusForm.reportValidity()) return;
  const v = Object.fromEntries(new FormData(statusForm).entries());
  const button = statusForm.querySelector("button[type=submit]");
  if (button) { button.disabled = true; button.textContent = "Checking…"; }
  try {
    const r = await postJson("/api/request-status", {referenceCode:v.referenceCode,email:v.email});
    let message = "";
    if (r.type === "request") {
      message = "Request: " + r.requestStatus + " · Payment: " + r.paymentStatus + ".";
      if (r.planCode) message += " Plan: " + r.planCode + ".";
      if (r.amount !== null && r.amount !== undefined) message += " Amount reference: " + r.currency + " " + Number(r.amount).toLocaleString() + ".";
      if (r.subscription) message += " Subscription reference: " + r.subscription.referenceCode + " · Status: " + r.subscription.status + " · Paid through: " + r.subscription.paidThrough + " · Next renewal: " + r.subscription.nextRenewalAt + ".";
      else message += " No payment has been taken online.";
    } else if (r.type === "cancellation") {
      message = "Cancellation request: " + r.status + " · Subscription: " + r.subscriptionCode + ".";
    } else if (r.type === "privacy") {
      message = "Privacy request: " + r.status + " · Type: " + r.requestType + ".";
    }
    show(statusOutput, message || "Request received.", "success");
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
  const v = Object.fromEntries(new FormData(cancellationForm).entries());
  const button = cancellationForm.querySelector("button[type=submit]");
  if (button) { button.disabled = true; button.textContent = "Submitting…"; }
  try {
    const r = await postJson("/api/cancel-subscription", {
      subscriptionCode:v.subscriptionCode, email:v.email, reason:v.reason,
      consent:cancellationForm.querySelector("[name=consent]")?.checked === true
    });
    cancellationForm.reset();
    show(cancellationOutput, r.message + " Reference: " + r.referenceCode + ".", "success");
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
  const v = Object.fromEntries(new FormData(privacyForm).entries());
  const button = privacyForm.querySelector("button[type=submit]");
  if (button) { button.disabled = true; button.textContent = "Submitting…"; }
  try {
    const r = await postJson("/api/privacy-request", {email:v.email,requestType:v.requestType,details:v.details});
    privacyForm.reset();
    show(privacyOutput, r.message + " Reference: " + r.referenceCode + ".", "success");
  } catch (error) {
    show(privacyOutput, error.message || "Could not submit privacy request.", "error");
  } finally {
    if (button) { button.disabled = false; button.textContent = "Submit privacy request"; }
  }
});

})();

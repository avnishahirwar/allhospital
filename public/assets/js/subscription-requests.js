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
      if (!turnstileToken) { show(status, "Complete the security check before submitting.", "error"); return; }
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
        if (window.turnstile) { try { window.turnstile.reset(); } catch {} }
      }
    });
  }
})();

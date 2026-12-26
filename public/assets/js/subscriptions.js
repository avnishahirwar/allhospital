(() => {
  "use strict";
  const API = "https://allhospital-subscriptions.avnishahirwar.workers.dev";
  const $ = id => document.getElementById(id);

  const status = (id, message, state = "") => {
    const node = $(id);
    if (!node) return;
    node.textContent = message;
    node.dataset.state = state;
  };

  async function post(path, payload) {
    const response = await fetch(API + path, {
      method: "POST",
      headers: { "Content-Type": "application/json", "Accept": "application/json" },
      body: JSON.stringify(payload)
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok || !result.ok) throw new Error(result.error || "The request could not be completed.");
    return result;
  }

  function values(form) {
    return Object.fromEntries(new FormData(form).entries());
  }

  function checked(form, name) {
    return Boolean(form.elements.namedItem(name)?.checked);
  }

  function bind(formId, path, outputId, map) {
    const form = $(formId);
    if (!form) return;
    form.addEventListener("submit", async event => {
      event.preventDefault();
      if (!form.reportValidity()) return;
      const button = form.querySelector('button[type="submit"]');
      const label = button?.textContent || "Submit";
      if (button) { button.disabled = true; button.textContent = "Submitting…"; }
      status(outputId, "Sending your request…");
      try {
        const payload = map(values(form), form);
        const result = await post(path, payload);
        const details = result.quoteRequired ? "A team member will review your custom quote request." :
          (result.amount ? " Indicative monthly price: " + result.currency + " " + result.amount.toLocaleString() + "." : "");
        status(outputId, (result.message || "Your request has been received.") +
          " Reference: " + result.referenceCode + "." + details, "success");
        form.reset();
      } catch (error) {
        status(outputId, error.message || "Unable to submit. Please try again.", "error");
      } finally {
        if (button) { button.disabled = false; button.textContent = label; }
      }
    });
  }

  bind("subscriptionForm", "/api/requests", "subscriptionStatus", (v, form) => ({
    organisation: v.organisation, contactName: v.contactName, role: v.role,
    email: v.email, phone: v.phone, countryCode: v.countryCode,
    planCode: v.planCode, locationsCount: v.locationsCount,
    message: v.message, website: v.website, consent: checked(form, "consent")
  }));

  bind("claimForm", "/api/claims", "claimStatus", (v, form) => ({
    facilityName: v.facilityName, state: v.state, district: v.district,
    profileUrl: v.profileUrl, claimantName: v.claimantName, claimantRole: v.claimantRole,
    email: v.email, phone: v.phone, authorityNote: v.authorityNote,
    evidenceUrl: v.evidenceUrl, correctionDetails: v.correctionDetails,
    website: v.website, consent: checked(form, "consent")
  }));

  bind("cancellationForm", "/api/cancel-requests", "cancellationStatus", (v, form) => ({
    subscriptionCode: v.subscriptionCode, email: v.email,
    reason: v.reason, consent: checked(form, "consent")
  }));

  bind("privacyRequestForm", "/api/privacy-requests", "privacyStatus", v => ({
    email: v.email, requestType: v.requestType, details: v.details
  }));

  const lookup = $("requestStatusForm");
  lookup?.addEventListener("submit", async event => {
    event.preventDefault();
    if (!lookup.reportValidity()) return;
    const button = lookup.querySelector('button[type="submit"]');
    if (button) button.disabled = true;
    status("requestStatusMessage", "Checking status…");
    try {
      const v = values(lookup);
      const result = await post("/api/request-status", {
        referenceCode: v.referenceCode, email: v.email
      });
      let details;
      if (result.type === "claim") {
        details = "Claim/correction status: " + result.status + ".";
      } else {
        details = "Request status: " + result.requestStatus + ".";
        if (result.subscription) details += " Subscription: " + result.subscription.status +
          ". Paid through: " + result.subscription.paidThrough + ". Next invoice due: " +
          result.subscription.nextDueAt + ".";
        else details += " Subscription is not yet active.";
      }
      status("requestStatusMessage", details, "success");
    } catch (error) {
      status("requestStatusMessage", error.message || "No matching request found.", "error");
    } finally {
      if (button) button.disabled = false;
    }
  });

  document.querySelectorAll("[data-select-plan]").forEach(button => {
    button.addEventListener("click", () => {
      const select = $("servicePlan");
      if (select) select.value = button.getAttribute("data-select-plan");
      $("subscriptionForm")?.scrollIntoView({ behavior: "smooth", block: "start" });
      $("orgName")?.focus({ preventScroll: true });
    });
  });
})();

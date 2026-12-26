(() => {
  const root = document.getElementById("subscriptionStatus");
  if (!root) return;
  const id = new URLSearchParams(location.search).get("id") || "";
  const tokenKey = "allhospital:subscription-token:" + id;
  const esc = value => String(value ?? "").replace(/[&<>"']/g, c => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  }[c]));
  const show = (text, state = "") => {
    root.innerHTML = '<p class="form-status" data-state="' + esc(state) + '">' + esc(text) + '</p>';
  };

  let token = null;
  try { token = localStorage.getItem(tokenKey); } catch {}
  if (!id || !token) {
    show("This browser does not have the private subscription token. Reopen this page in the browser used at checkout. If the token is lost, use your UPI app or bank portal to cancel the mandate and contact AllHospital through the official request form.", "error");
    return;
  }

  const date = value => value ? new Date(value).toLocaleString() : "Not yet available";
  async function load() {
    show("Loading subscription status…", "pending");
    const response = await fetch("/api/subscriptions/status?id=" + encodeURIComponent(id), {
      headers: { "Authorization": "Bearer " + token, "Accept": "application/json" },
      credentials: "same-origin"
    });
    const body = await response.json().catch(() => ({}));
    if (!response.ok || !body.subscription) throw new Error(body.error || "Subscription not found.");

    const s = body.subscription;
    const access = s.entitlementStatus === "active" ? "Active — payment confirmed" :
      s.entitlementStatus === "cancelled" ? "Cancelled / expired" :
      s.entitlementStatus === "past_due" ? "Payment issue — check mandate" :
      "Pending — payment confirmation not complete";

    root.innerHTML =
      '<div class="subscription-summary">' +
      '<p class="eyebrow eyebrow-dark">SUBSCRIPTION STATUS</p><h2>' + esc(s.planName) + '</h2>' +
      '<p class="service-price">' + esc(s.currency) + ' ' + esc(s.amount) + ' <span>/ month</span></p>' +
      '<dl class="subscription-details">' +
      '<div><dt>Organisation</dt><dd>' + esc(s.businessName) + '</dd></div>' +
      '<div><dt>Access status</dt><dd>' + esc(access) + '</dd></div>' +
      '<div><dt>Provider status</dt><dd>' + esc(s.providerStatus) + '</dd></div>' +
      '<div><dt>Last payment</dt><dd>' + esc(s.lastPaymentStatus || "No successful payment recorded") + '</dd></div>' +
      '<div><dt>Last payment date</dt><dd>' + esc(date(s.lastPaymentAt)) + '</dd></div>' +
      '<div><dt>Next scheduled payment</dt><dd>' + esc(date(s.nextPaymentDate)) + '</dd></div>' +
      '</dl><p class="form-security-note">Paid access is active only after successful payment confirmation. Mandate approval alone is not proof of a successful payment.</p>' +
      (["CANCELLED", "COMPLETED", "EXPIRED"].includes(String(s.providerStatus).toUpperCase())
        ? "<p>This subscription is no longer scheduled for renewal.</p>"
        : '<button id="cancelSubscription" class="button button-outline" type="button">Cancel recurring subscription</button>') +
      '<p id="portalMessage" class="form-status" role="status" aria-live="polite"></p></div>';

    const cancel = document.getElementById("cancelSubscription");
    if (cancel) cancel.addEventListener("click", async () => {
      if (!confirm("Request cancellation of this recurring subscription? Future scheduled collections will stop after the provider confirms cancellation.")) return;
      cancel.disabled = true;
      const message = document.getElementById("portalMessage");
      message.textContent = "Sending cancellation request…";
      try {
        const resultResponse = await fetch("/api/subscriptions/cancel", {
          method: "POST",
          headers: { "Content-Type": "application/json", "Authorization": "Bearer " + token },
          body: JSON.stringify({ id }),
          credentials: "same-origin"
        });
        const result = await resultResponse.json().catch(() => ({}));
        if (!resultResponse.ok) throw new Error(result.error || "Cancellation could not be confirmed.");
        message.textContent = result.message || "Cancellation request sent.";
        await load();
      } catch (error) {
        message.textContent = error instanceof Error ? error.message : "Cancellation request failed.";
        cancel.disabled = false;
      }
    });
  }
  load().catch(error => show(error instanceof Error ? error.message : "Subscription details unavailable.", "error"));
})();
(() => {
  "use strict";
  const API = "https://allhospital-subscriptions.avnishahirwar.workers.dev";
  const $ = id => document.getElementById(id);
  let token = sessionStorage.getItem("allhospitalAdminToken") || "";

  async function call(path, method = "GET", body) {
    const headers = { "Authorization": "Bearer " + token, "Accept": "application/json" };
    if (body) headers["Content-Type"] = "application/json";
    const response = await fetch(API + path, {
      method, headers, body: body ? JSON.stringify(body) : undefined
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || !data.ok) throw new Error(data.error || "Admin action failed.");
    return data;
  }

  function node(tag, text, className) {
    const element = document.createElement(tag);
    if (text !== undefined && text !== null) element.textContent = String(text);
    if (className) element.className = className;
    return element;
  }

  function field(card, label, value) {
    const p = node("p");
    const strong = node("strong", label + ": ");
    p.append(strong, document.createTextNode(value === null || value === undefined || value === "" ? "—" : String(value)));
    card.append(p);
  }

  function money(row) {
    return row.amount_minor === null || row.amount_minor === undefined
      ? "Custom quote" : row.currency + " " + (Number(row.amount_minor) / 100).toLocaleString();
  }

  function action(label, handler) {
    const button = node("button", label);
    button.type = "button";
    button.addEventListener("click", handler);
    return button;
  }

  function empty(id, message) {
    $(id).replaceChildren(node("div", message, "admin-empty"));
  }

  async function refresh() {
    $("adminStatus").textContent = "Loading protected records…";
    try {
      const [requests, subscriptions, cancellations, claims, privacy] = await Promise.all([
        call("/api/admin/requests"), call("/api/admin/subscriptions"),
        call("/api/admin/cancellations"), call("/api/admin/claims"), call("/api/admin/privacy")
      ]);
      renderRequests(requests.rows || []);
      renderSubscriptions(subscriptions.rows || []);
      renderCancellations(cancellations.rows || []);
      renderClaims(claims.rows || []);
      renderPrivacy(privacy.rows || []);
      $("adminCounts").textContent = (requests.rows || []).length + " requests · " +
        (subscriptions.rows || []).length + " subscriptions · " +
        (cancellations.rows || []).length + " cancellations · " +
        (claims.rows || []).length + " claims · " + (privacy.rows || []).length + " privacy requests";
      $("adminPanel").hidden = false;
      $("adminStatus").textContent = "Authenticated. Records loaded from the private database.";
    } catch (error) {
      $("adminPanel").hidden = true;
      $("adminStatus").textContent = error.message || "Admin access failed.";
      $("adminStatus").dataset.state = "error";
      sessionStorage.removeItem("allhospitalAdminToken");
      token = "";
    }
  }

  function renderRequests(rows) {
    const target = $("adminRequests"); target.replaceChildren();
    if (!rows.length) return empty("adminRequests", "No subscription enquiries yet.");
    rows.forEach(row => {
      const card = node("article", undefined, "admin-record");
      card.append(node("h3", row.organisation_name));
      field(card, "Request reference", row.reference_code);
      field(card, "Contact", row.contact_name + " · " + row.contact_role);
      field(card, "Email / phone", row.email + " · " + row.phone);
      field(card, "Plan", row.plan_name);
      field(card, "Monthly price", money(row));
      field(card, "Locations / country", row.locations_count + " · " + row.country_code);
      field(card, "Status", row.status);
      field(card, "Message", row.request_message);
      const actions = node("div", undefined, "admin-record-actions");
      const select = document.createElement("select");
      ["contacted","quoted","awaiting_payment","rejected","cancelled"].forEach(value => {
        const option = node("option", value.replace(/_/g, " "));
        option.value = value; if (row.status === value) option.selected = true;
        select.append(option);
      });
      actions.append(select, action("Update status", async () => {
        try { await call("/api/admin/requests/" + row.id, "PATCH", { status: select.value }); await refresh(); }
        catch (error) { alert(error.message); }
      }));
      if (!["active","cancelled","rejected"].includes(row.status)) {
        actions.append(action("Activate after bank confirmation", async () => {
          const invoiceReference = prompt("Verified invoice reference:");
          if (!invoiceReference) return;
          const paymentReference = prompt("Confirmed bank/UPI transaction reference:");
          if (!paymentReference) return;
          let amountMinor;
          if (row.amount_minor === null) {
            const amount = prompt("Approved monthly quote in " + row.currency + ":");
            if (!amount || !Number.isFinite(Number(amount)) || Number(amount) <= 0) return;
            amountMinor = Math.round(Number(amount) * 100);
          }
          const paymentMethod = prompt("bank_transfer or merchant_upi", "bank_transfer");
          if (!paymentMethod) return;
          try {
            const activated = await call("/api/admin/requests/" + row.id + "/activate", "POST",
              { invoiceReference, paymentReference, paymentMethod, amountMinor });
            alert("Activated. Subscription reference: " + activated.subscriptionCode);
            await refresh();
          } catch (error) { alert(error.message); }
        }));
      }
      card.append(actions); target.append(card);
    });
  }

  function renderSubscriptions(rows) {
    const target = $("adminSubscriptions"); target.replaceChildren();
    if (!rows.length) return empty("adminSubscriptions", "No subscriptions are active.");
    rows.forEach(row => {
      const card = node("article", undefined, "admin-record");
      card.append(node("h3", row.organisation_name));
      field(card, "Subscription reference", row.subscription_code);
      field(card, "Contact", row.contact_name + " · " + row.email);
      field(card, "Plan", row.plan_name); field(card, "Monthly payment", money(row));
      field(card, "Status", row.status);
      field(card, "Paid through / next due", row.current_period_end + " · " + row.next_due_at);
      field(card, "Last invoice / payment", row.last_invoice_reference + " · " + row.last_payment_reference);
      const actions = node("div", undefined, "admin-record-actions");
      if (["active","past_due"].includes(row.status)) {
        actions.append(action("Record renewal payment", async () => {
          const invoiceReference = prompt("New invoice reference:");
          if (!invoiceReference) return;
          const paymentReference = prompt("Confirm bank credit, then enter transaction reference:");
          if (!paymentReference) return;
          const paymentMethod = prompt("bank_transfer or merchant_upi", "bank_transfer");
          if (!paymentMethod) return;
          try {
            const renewed = await call("/api/admin/subscriptions/" + row.id + "/renew", "POST",
              { invoiceReference, paymentReference, paymentMethod });
            alert("Renewed through " + renewed.paidThrough); await refresh();
          } catch (error) { alert(error.message); }
        }));
        actions.append(action("Cancel future renewals", async () => {
          const reason = prompt("Admin note:", "Customer requested cancellation");
          if (reason === null) return;
          try { await call("/api/admin/subscriptions/" + row.id + "/cancel", "POST", { reason }); await refresh(); }
          catch (error) { alert(error.message); }
        }));
      }
      card.append(actions); target.append(card);
    });
  }

  async function resolve(kind, row, status) {
    const notes = prompt("Optional review note:", "");
    if (notes === null) return;
    try { await call("/api/admin/" + kind + "/" + row.id + "/resolve", "POST", { status, notes }); await refresh(); }
    catch (error) { alert(error.message); }
  }

  function renderCancellations(rows) {
    const target = $("adminCancellations"); target.replaceChildren();
    if (!rows.length) return empty("adminCancellations", "No cancellation requests.");
    rows.forEach(row => {
      const card = node("article", undefined, "admin-record");
      card.append(node("h3", row.subscription_code));
      field(card, "Reference", row.reference_code); field(card, "Email", row.email);
      field(card, "Reason", row.reason); field(card, "Status", row.status);
      const actions = node("div", undefined, "admin-record-actions");
      if (row.status === "pending") {
        actions.append(action("Approve", () => resolve("cancellations", row, "approved")));
        actions.append(action("Reject", () => resolve("cancellations", row, "rejected")));
      }
      card.append(actions); target.append(card);
    });
  }

  function renderClaims(rows) {
    const target = $("adminClaims"); target.replaceChildren();
    if (!rows.length) return empty("adminClaims", "No hospital claims or corrections.");
    rows.forEach(row => {
      const card = node("article", undefined, "admin-record");
      card.append(node("h3", row.facility_name));
      field(card, "Reference", row.reference_code); field(card, "Location", row.district_name + ", " + row.state_name);
      field(card, "Authorised contact", row.claimant_name + " · " + row.claimant_role);
      field(card, "Email / phone", row.official_email + " · " + row.phone);
      field(card, "Evidence URL", row.evidence_url); field(card, "Requested correction", row.correction_details);
      field(card, "Status", row.status);
      const actions = node("div", undefined, "admin-record-actions");
      [["under_review","Under review"],["needs_information","Needs information"],["approved","Approve"],["rejected","Reject"]]
        .forEach(([value,label]) => actions.append(action(label, () => resolve("claims", row, value))));
      card.append(actions); target.append(card);
    });
  }

  function renderPrivacy(rows) {
    const target = $("adminPrivacy"); target.replaceChildren();
    if (!rows.length) return empty("adminPrivacy", "No privacy requests.");
    rows.forEach(row => {
      const card = node("article", undefined, "admin-record");
      card.append(node("h3", row.request_type + " · " + row.reference_code));
      field(card, "Email", row.email); field(card, "Details", row.request_details); field(card, "Status", row.status);
      const actions = node("div", undefined, "admin-record-actions");
      [["under_review","Under review"],["completed","Completed"],["rejected","Rejected"]]
        .forEach(([value,label]) => actions.append(action(label, () => resolve("privacy", row, value))));
      card.append(actions); target.append(card);
    });
  }

  $("adminLoginForm")?.addEventListener("submit", async event => {
    event.preventDefault();
    token = $("adminToken").value.trim();
    $("adminStatus").textContent = "Checking access…";
    try {
      await call("/api/admin/requests");
      sessionStorage.setItem("allhospitalAdminToken", token);
      $("adminToken").value = "";
      await refresh();
    } catch (error) {
      token = ""; sessionStorage.removeItem("allhospitalAdminToken");
      $("adminStatus").textContent = error.message || "Access denied.";
      $("adminStatus").dataset.state = "error";
    }
  });
  $("adminLogout")?.addEventListener("click", () => {
    sessionStorage.removeItem("allhospitalAdminToken"); token = "";
    $("adminPanel").hidden = true; $("adminToken").value = "";
    $("adminStatus").textContent = "Logged out.";
  });
  $("adminRefresh")?.addEventListener("click", refresh);
  if (token) refresh();
})();

(() => {
  "use strict";
  const $ = id => document.getElementById(id);
  let token = sessionStorage.getItem("allhospitalAdminToken") || "";

  async function api(path, method = "GET", body = null) {
    const headers = { "Authorization": "Bearer " + token, "Accept": "application/json" };
    if (body) headers["Content-Type"] = "application/json";
    const response = await fetch(path, {
      method, headers, credentials: "same-origin",
      body: body ? JSON.stringify(body) : undefined
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok || result.ok !== true) throw new Error(result.error || "Admin request failed.");
    return result;
  }

  function el(tag, content, className) {
    const item = document.createElement(tag);
    if (content !== undefined && content !== null) item.textContent = String(content);
    if (className) item.className = className;
    return item;
  }
  function field(card, label, value) {
    const p = el("p");
    p.append(el("strong", label + ": "));
    p.append(document.createTextNode(value === null || value === undefined || value === "" ? "—" : String(value)));
    card.append(p);
  }
  function button(label, handler) {
    const b = el("button", label);
    b.type = "button";
    b.addEventListener("click", handler);
    return b;
  }
  function empty(id, message) {
    $(id).replaceChildren(el("div", message, "admin-empty"));
  }
  function money(amountMinor, currency) {
    return amountMinor === null || amountMinor === undefined
      ? "Custom / not priced" : currency + " " + (Number(amountMinor) / 100).toLocaleString();
  }

  async function refresh() {
    $("adminStatus").textContent = "Loading private records…";
    try {
      const results = await Promise.all([
        api("/api/admin/requests"),
        api("/api/admin/subscriptions"),
        api("/api/admin/cancellations"),
        api("/api/admin/privacy")
      ]);
      drawRequests(results[0].rows || []);
      drawSubscriptions(results[1].rows || []);
      drawCancellations(results[2].rows || []);
      drawPrivacy(results[3].rows || []);
      $("adminCounts").textContent =
        (results[0].rows || []).length + " requests · " +
        (results[1].rows || []).length + " subscriptions · " +
        (results[2].rows || []).length + " cancellations · " +
        (results[3].rows || []).length + " privacy requests";
      $("adminPanel").hidden = false;
      $("adminStatus").textContent = "Authenticated. Records loaded from the private database.";
      $("adminStatus").dataset.state = "success";
    } catch (error) {
      $("adminPanel").hidden = true;
      $("adminStatus").textContent = error.message || "Admin access failed.";
      $("adminStatus").dataset.state = "error";
      token = "";
      sessionStorage.removeItem("allhospitalAdminToken");
    }
  }

  function drawRequests(rows) {
    const list = $("adminRequests");
    list.replaceChildren();
    if (!rows.length) return empty("adminRequests", "No incoming requests yet.");
    rows.forEach(row => {
      const card = el("article", undefined, "admin-record");
      card.append(el("h3", row.organization_name || row.facility_name || "Organisation request"));
      field(card, "Request reference", row.request_id);
      field(card, "Type", row.request_type);
      field(card, "Contact", row.contact_name + " · " + row.contact_role);
      field(card, "Email / phone", row.email + " · " + row.phone);
      field(card, "Location", [row.district,row.state,row.country].filter(Boolean).join(", "));
      field(card, "Plan / billing", (row.plan_code || "—") + " · " + (row.billing_cycle || "—"));
      field(card, "Amount reference", money(row.amount_minor, row.currency));
      field(card, "Request / payment", row.status + " · " + row.payment_status);
      field(card, "Invoice / payment reference", (row.invoice_reference || "—") + " · " + (row.payment_reference || "—"));
      field(card, "Message", row.message || "—");

      const controls = el("div", undefined, "admin-record-actions");
      const statusSelect = document.createElement("select");
      ["new","in_review","awaiting_payment","rejected","closed"].forEach(value => {
        const op = el("option", value.replace(/_/g, " "));
        op.value = value;
        if (row.status === value) op.selected = true;
        statusSelect.append(op);
      });
      const paymentSelect = document.createElement("select");
      ["not_due","invoice_issued","pending","paid","failed","refunded","cancelled"].forEach(value => {
        const op = el("option", value.replace(/_/g, " "));
        op.value = value;
        if (row.payment_status === value) op.selected = true;
        paymentSelect.append(op);
      });
      controls.append(statusSelect, paymentSelect);
      controls.append(button("Save request / invoice status", async () => {
        const invoiceReference = prompt("Invoice reference (leave blank if not issued):", row.invoice_reference || "");
        if (invoiceReference === null) return;
        try {
          await api("/api/admin/requests/" + row.request_id, "PATCH", {
            status: statusSelect.value,
            paymentStatus: paymentSelect.value,
            invoiceReference
          });
          await refresh();
        } catch (error) { alert(error.message); }
      }));
      if (row.request_type === "subscription" && !["active","rejected","closed"].includes(row.status)) {
        controls.append(button("Activate after cleared bank credit", async () => {
          const invoiceReference = prompt("Verified invoice reference:");
          if (!invoiceReference) return;
          const paymentReference = prompt("Bank/UPI transaction reference after confirming cleared funds:");
          if (!paymentReference) return;
          if (!confirm("Confirm that the funds are visible as cleared credit in the receiving bank account. Continue?")) return;
          try {
            const result = await api("/api/admin/requests/" + row.request_id + "/activate", "POST", {
              invoiceReference, paymentReference
            });
            alert(result.subscriptionCode
              ? "Subscription activated. Reference: " + result.subscriptionCode
              : "One-time service marked paid after bank confirmation.");
            await refresh();
          } catch (error) { alert(error.message); }
        }));
      }
      list.append(card);
    });
  }

  function drawSubscriptions(rows) {
    const list = $("adminSubscriptions");
    list.replaceChildren();
    if (!rows.length) return empty("adminSubscriptions", "No recurring subscriptions activated yet.");
    rows.forEach(row => {
      const card = el("article", undefined, "admin-record");
      card.append(el("h3", row.organization_name));
      field(card, "Subscription reference", row.subscription_code);
      field(card, "Request reference", row.request_id);
      field(card, "Plan / interval", row.plan_code + " · " + row.billing_cycle);
      field(card, "Price", money(row.amount_minor, row.currency));
      field(card, "Status / payment", row.subscription_status + " · " + row.payment_status);
      field(card, "Paid through", row.period_ends_at);
      field(card, "Next renewal", row.next_renewal_at);
      field(card, "Invoice / last payment", (row.invoice_reference || "—") + " · " + (row.payment_reference || "—"));
      const controls = el("div", undefined, "admin-record-actions");
      if (["active","paused"].includes(row.subscription_status)) {
        if (!row.cancel_at_period_end) controls.append(button("Record renewal after bank credit", async () => {
          const invoiceReference = prompt("New invoice reference:");
          if (!invoiceReference) return;
          const paymentReference = prompt("New bank/UPI transaction reference after confirming bank credit:");
          if (!paymentReference) return;
          if (!confirm("Have you verified cleared payment in the receiving account?")) return;
          try {
            await api("/api/admin/subscriptions/" + row.subscription_id + "/renew", "POST", {
              invoiceReference, paymentReference
            });
            await refresh();
          } catch (error) { alert(error.message); }
        }));
        controls.append(button(row.cancel_at_period_end ? "Cancellation scheduled" : "Stop future manual renewals", async () => {
          if (row.cancel_at_period_end) return;
          if (!confirm("Mark this subscription to stop at the current paid-through date? No refund is issued by this action.")) return;
          try {
            await api("/api/admin/subscriptions/" + row.subscription_id + "/cancel", "POST", {
              reason: "Owner confirmed no future renewal."
            });
            await refresh();
          } catch (error) { alert(error.message); }
        }));
      }
      list.append(card);
    });
  }

  async function resolve(kind, id, status) {
    const notes = prompt("Optional admin note:", "");
    if (notes === null) return;
    try {
      await api("/api/admin/" + kind + "/" + id + "/resolve", "POST", { status, notes });
      await refresh();
    } catch (error) { alert(error.message); }
  }

  function drawCancellations(rows) {
    const list = $("adminCancellations");
    list.replaceChildren();
    if (!rows.length) return empty("adminCancellations", "No cancellation requests.");
    rows.forEach(row => {
      const card = el("article", undefined, "admin-record");
      card.append(el("h3", row.subscription_code));
      field(card, "Cancellation reference", row.reference_code);
      field(card, "Billing email", row.email);
      field(card, "Reason", row.reason);
      field(card, "Status", row.status);
      const controls = el("div", undefined, "admin-record-actions");
      if (!["approved","rejected"].includes(row.status)) {
        controls.append(button("Approve at paid-period end", () => resolve("cancellations", row.cancellation_id, "approved")));
        controls.append(button("Reject", () => resolve("cancellations", row.cancellation_id, "rejected")));
      }
      card.append(controls);
      list.append(card);
    });
  }

  function drawPrivacy(rows) {
    const list = $("adminPrivacy");
    list.replaceChildren();
    if (!rows.length) return empty("adminPrivacy", "No privacy requests.");
    rows.forEach(row => {
      const card = el("article", undefined, "admin-record");
      card.append(el("h3", row.request_type + " · " + row.reference_code));
      field(card, "Email", row.email);
      field(card, "Details", row.details);
      field(card, "Status", row.status);
      const controls = el("div", undefined, "admin-record-actions");
      [["in_review","Under review"],["completed","Completed"],["rejected","Rejected"]].forEach(([value,label]) => {
        controls.append(button(label, () => resolve("privacy", row.privacy_request_id, value)));
      });
      card.append(controls);
      list.append(card);
    });
  }

  $("adminLoginForm")?.addEventListener("submit", async event => {
    event.preventDefault();
    token = $("adminToken").value.trim();
    $("adminStatus").textContent = "Checking access…";
    try {
      await api("/api/admin/requests");
      sessionStorage.setItem("allhospitalAdminToken", token);
      $("adminToken").value = "";
      await refresh();
    } catch (error) {
      token = "";
      sessionStorage.removeItem("allhospitalAdminToken");
      $("adminStatus").textContent = error.message || "Access denied.";
      $("adminStatus").dataset.state = "error";
    }
  });

  $("adminLogout")?.addEventListener("click", () => {
    token = "";
    sessionStorage.removeItem("allhospitalAdminToken");
    $("adminPanel").hidden = true;
    $("adminToken").value = "";
    $("adminStatus").textContent = "Logged out.";
  });

  $("adminRefresh")?.addEventListener("click", refresh);
  if (token) refresh();
})();

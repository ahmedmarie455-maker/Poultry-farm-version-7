/* Mar3y ERP — narrowly scoped cloud transaction commands.
 * Financial writes run only through vetted database RPCs, never direct table inserts.
 * Keep the caller-generated idempotency key stable across retries.
 */
(function (root) {
  "use strict";

  const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

  function requireUuid(value, label, optional) {
    if (optional && (value === null || value === undefined || value === "")) return null;
    const result = String(value || "").trim();
    if (!UUID_RE.test(result)) throw new Error(label + " must be a valid UUID.");
    return result;
  }

  function decimal(value, places, label, minimum) {
    const number = Number(value);
    if (!Number.isFinite(number) || number < minimum) {
      throw new Error(label + " must be a valid number.");
    }
    const rounded = Number(number.toFixed(places));
    if (Math.abs(number - rounded) > 1e-9) {
      throw new Error(label + " supports at most " + places + " decimal places.");
    }
    return rounded.toFixed(places).replace(/(?:\.0+|(?:(\.\d*?)0+))$/, "$1");
  }

  function normalizePurchaseRequest(request) {
    if (!request || typeof request !== "object" || Array.isArray(request)) {
      throw new Error("Purchase invoice request must be an object.");
    }
    const organizationId = requireUuid(request.organization_id, "organization_id", false);
    const idempotencyKey = requireUuid(request.idempotency_key, "idempotency_key", false);
    const supplierId = requireUuid(request.supplier_id, "supplier_id", false);
    const cycleId = requireUuid(request.cycle_id, "cycle_id", true);
    const partnerAmount = decimal(request.partner_capital_amount === undefined ? 0 : request.partner_capital_amount, 2, "partner_capital_amount", 0);
    const partnerAmountValue = Number(partnerAmount);
    if (partnerAmountValue === 0 && request.partner_id) {
      throw new Error("partner_id must be omitted when partner_capital_amount is zero.");
    }
    const partnerId = requireUuid(request.partner_id, "partner_id", partnerAmountValue === 0);

    const invoiceNumber = String(request.invoice_number || "").trim();
    if (!invoiceNumber || invoiceNumber.length > 80) {
      throw new Error("Invoice number is required and cannot exceed 80 characters.");
    }
    const invoiceDate = String(request.invoice_date || "").trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(invoiceDate) || Number.isNaN(Date.parse(invoiceDate + "T00:00:00Z"))) {
      throw new Error("A valid invoice date in YYYY-MM-DD format is required.");
    }
    const notes = String(request.notes || "").trim();
    if (notes.length > 2000) throw new Error("Notes cannot exceed 2000 characters.");
    if (!Array.isArray(request.lines) || request.lines.length < 1 || request.lines.length > 100) {
      throw new Error("A purchase invoice must contain between 1 and 100 lines.");
    }

    const lines = request.lines.map((line, index) => {
      if (!line || typeof line !== "object" || Array.isArray(line)) {
        throw new Error("Purchase line " + (index + 1) + " is invalid.");
      }
      return {
        item_id: requireUuid(line.item_id, "Line " + (index + 1) + " item_id", false),
        warehouse_id: requireUuid(line.warehouse_id, "Line " + (index + 1) + " warehouse_id", false),
        quantity: decimal(line.quantity, 3, "Line " + (index + 1) + " quantity", Number.MIN_VALUE),
        unit_cost: decimal(line.unit_cost, 4, "Line " + (index + 1) + " unit_cost", 0)
      };
    });

    return {
      organization_id: organizationId,
      idempotency_key: idempotencyKey,
      invoice_number: invoiceNumber,
      invoice_date: invoiceDate,
      supplier_id: supplierId,
      cycle_id: cycleId,
      partner_id: partnerId,
      partner_capital_amount: partnerAmount,
      notes,
      lines
    };
  }

  function create(client) {
    if (!client || typeof client.rpc !== "function" || !client.auth || typeof client.auth.getUser !== "function") {
      throw new Error("Authenticated Supabase client is not initialized.");
    }

    return Object.freeze({
      async setInventoryAccountMapping(request) {
        if (!request || typeof request !== "object") throw new Error("Inventory mapping request is required.");
        const organizationId = requireUuid(request.organization_id, "organization_id", false);
        const itemId = requireUuid(request.item_id, "item_id", false);
        const allowedKeys = ["feed_inventory", "medicine_inventory", "supplies_inventory"];
        const accountKey = String(request.inventory_account_key || "");
        if (!allowedKeys.includes(accountKey)) throw new Error("Unsupported inventory account mapping.");

        const { data: userData, error: userError } = await client.auth.getUser();
        if (userError) throw userError;
        if (!userData || !userData.user) throw new Error("Authentication required.");

        const { data, error } = await client.rpc("set_inventory_item_account_mapping", {
          p_organization_id: organizationId,
          p_item_id: itemId,
          p_inventory_account_key: accountKey
        });
        if (error) throw error;
        if (data !== accountKey) throw new Error("The inventory mapping RPC returned an unexpected response.");
        return data;
      },

      async createPurchaseInvoice(request) {
        const payload = normalizePurchaseRequest(request);
        const { data: userData, error: userError } = await client.auth.getUser();
        if (userError) throw userError;
        if (!userData || !userData.user) throw new Error("Authentication required.");

        const { data, error } = await client.rpc("create_purchase_invoice", { p_request: payload });
        if (error) throw error;
        if (!data || !data.purchase_invoice_id || !data.journal_entry_id) {
          throw new Error("The purchase invoice RPC returned an unexpected response.");
        }
        return data;
      }
    });
  }

  root.SupabaseTransactionLayer = Object.freeze({
    create,
    normalizePurchaseRequest
  });
})(typeof window !== "undefined" ? window : globalThis);

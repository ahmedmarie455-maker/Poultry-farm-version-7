/* Mar3y ERP — Supabase read-only workspace data layer.
 * All reads run through the signed-in user's Supabase client and existing RLS.
 * No service-role key, arbitrary SQL, or write operations belong in this browser module.
 */
(function (root) {
  "use strict";

  const TABLES = Object.freeze({
    farms: "farms",
    sheds: "sheds",
    cycles: "production_cycles",
    dailyLogs: "cycle_daily_logs",
    vaccinations: "cycle_vaccinations",
    checklist: "cycle_checklist_items",
    accounts: "accounts",
    periods: "accounting_periods",
    journalEntries: "journal_entries",
    journalLines: "journal_lines",
    partners: "partners",
    suppliers: "suppliers",
    customers: "customers",
    warehouses: "warehouses",
    inventoryItems: "inventory_items",
    stockMovements: "stock_movements",
    purchaseInvoices: "purchase_invoices",
    purchaseInvoiceLines: "purchase_invoice_lines"
  });

  const COLUMNS = Object.freeze({
    farms: "id, organization_id, code, name, address, is_active, created_at",
    sheds: "id, organization_id, farm_id, code, name, capacity_birds, is_active, created_at",
    cycles: "id, organization_id, farm_id, shed_id, cycle_code, breed, strain, status, planned_start_date, started_on, ended_on, initial_birds, planned_birds, actual_initial_birds, target_market_age_days, target_average_weight_kg, chick_supplier_id, chick_unit_cost, notes, created_by, created_at, updated_at",
    dailyLogs: "id, organization_id, cycle_id, log_date, day_number, mortality_birds, cull_birds, feed_kg, feed_cost, average_weight_kg, water_liters, temperature_min_c, temperature_max_c, humidity_percent, medicine_notes, general_notes, recorded_by, created_at, updated_at",
    vaccinations: "id, organization_id, cycle_id, vaccine_name, target_age_days, scheduled_date, administered_date, dose, administration_route, status, administered_by, notes, recorded_by, created_at, updated_at",
    checklist: "id, organization_id, cycle_id, title, category, due_date, is_required, is_completed, completed_at, completed_by, sort_order, notes, created_by, created_at, updated_at",
    accounts: "id, organization_id, account_code, account_name, account_type, normal_balance, parent_account_id, is_postable, is_active, system_key, created_at",
    periods: "id, organization_id, period_name, starts_on, ends_on, status, closed_at, closed_by, created_at",
    journalEntries: "id, organization_id, entry_number, entry_date, accounting_period_id, description, source_module, source_table, source_record_id, status, currency_code, exchange_rate, idempotency_key, reversal_of_id, created_by, created_at, posted_by, posted_at",
    journalLines: "id, organization_id, journal_entry_id, line_number, account_id, description, debit, credit, currency_code, farm_id, shed_id, party_type, party_id, created_at",
    partners: "id, organization_id, name, phone, ownership_pct, profit_share_pct, is_active, notes, created_at, updated_at",
    suppliers: "id, organization_id, code, name, phone, address, tax_number, opening_balance, is_active, notes, created_at, updated_at",
    customers: "id, organization_id, code, name, phone, address, tax_number, opening_balance, is_active, notes, created_at, updated_at",
    warehouses: "id, organization_id, code, name, warehouse_type, is_active, notes, created_at, updated_at",
    inventoryItems: "id, organization_id, code, name, category, unit, inventory_account_key, min_qty, is_active, notes, created_at, updated_at",
    stockMovements: "id, organization_id, item_id, warehouse_id, movement_date, direction, movement_type, quantity, unit_cost, total_cost, cycle_id, reference_type, reference_id, idempotency_key, notes, created_at",
    purchaseInvoices: "id, organization_id, invoice_number, invoice_date, supplier_id, supplier_name_snapshot, cycle_id, notes, total_amount, partner_capital_amount, outstanding_amount, partner_id, status, journal_entry_id, idempotency_key, created_by, created_at",
    purchaseInvoiceLines: "id, organization_id, purchase_invoice_id, line_number, item_id, item_code_snapshot, item_name_snapshot, unit_snapshot, warehouse_id, warehouse_name_snapshot, quantity, unit_cost, line_total, inventory_account_id, created_at"
  });

  function create(client) {
    if (!client || typeof client.from !== "function" || !client.auth) {
      throw new Error("Supabase client is not initialized.");
    }

    async function requireIdentity(organizationId) {
      const { data: userData, error: userError } = await client.auth.getUser();
      if (userError) throw userError;
      if (!userData || !userData.user) throw new Error("Authentication required.");
      const { data: membership, error: membershipError } = await client
        .from("organization_members")
        .select("id, organization_id, user_id, display_name, role, is_active")
        .eq("user_id", userData.user.id)
        .eq("organization_id", organizationId)
        .eq("is_active", true)
        .maybeSingle();
      if (membershipError) throw membershipError;
      if (!membership) throw new Error("No active membership for the selected organization.");
      return { user: userData.user, membership };
    }

    async function readTable(key, organizationId, configure) {
      const table = TABLES[key];
      const columns = COLUMNS[key];
      if (!table || !columns) throw new Error("Unsupported workspace resource: " + key);
      let query = client.from(table).select(columns).eq("organization_id", organizationId);
      if (typeof configure === "function") query = configure(query) || query;
      const { data, error } = await query;
      if (error) throw error;
      return Array.isArray(data) ? data : [];
    }

    async function readChildren(key, organizationId, cycleIds) {
      if (!cycleIds.length) return [];
      return readTable(key, organizationId, query => query.in("cycle_id", cycleIds));
    }

    return Object.freeze({
      async loadWorkspace(organizationId) {
        if (!organizationId) throw new Error("organizationId is required.");
        const identity = await requireIdentity(organizationId);
        const isFinanceRole = ["owner", "admin", "accountant"].includes(String(identity.membership.role || "").toLowerCase());
        const [farms, sheds, cycles, accounts, periods, partners, suppliers, customers, warehouses, inventoryItems, stockMovements] = await Promise.all([
          readTable("farms", organizationId, q => q.order("name")),
          readTable("sheds", organizationId, q => q.order("name")),
          readTable("cycles", organizationId, q => q.order("created_at", { ascending: false })),
          isFinanceRole ? readTable("accounts", organizationId, q => q.order("account_code")) : Promise.resolve([]),
          isFinanceRole ? readTable("periods", organizationId, q => q.order("starts_on", { ascending: false })) : Promise.resolve([]),
          isFinanceRole ? readTable("partners", organizationId, q => q.order("name")) : Promise.resolve([]),
          readTable("suppliers", organizationId, q => q.order("name")),
          readTable("customers", organizationId, q => q.order("name")),
          readTable("warehouses", organizationId, q => q.order("name")),
          readTable("inventoryItems", organizationId, q => q.order("name")),
          readTable("stockMovements", organizationId, q => q.order("movement_date", { ascending: false }).limit(500))
        ]);
        const cycleIds = cycles.map(cycle => cycle.id);
        const [dailyLogs, vaccinations, checklist] = await Promise.all([
          readChildren("dailyLogs", organizationId, cycleIds),
          readChildren("vaccinations", organizationId, cycleIds),
          readChildren("checklist", organizationId, cycleIds)
        ]);
        return {
          organizationId,
          user: { id: identity.user.id, email: identity.user.email || null },
          membership: identity.membership,
          isFinanceRole,
          farms, sheds, cycles, dailyLogs, vaccinations, checklist, accounts, periods,
          partners, suppliers, customers, warehouses, inventoryItems, stockMovements,
          loadedAt: new Date().toISOString()
        };
      },

      async listJournalEntries(organizationId, options) {
        if (!organizationId) throw new Error("organizationId is required.");
        const identity = await requireIdentity(organizationId);
        if (!["owner", "admin", "accountant"].includes(String(identity.membership.role || "").toLowerCase())) {
          throw new Error("Finance role required to read journal entries.");
        }
        const opts = options || {};
        const limit = Math.max(1, Math.min(200, Number(opts.limit) || 50));
        let query = client.from(TABLES.journalEntries).select(COLUMNS.journalEntries)
          .eq("organization_id", organizationId)
          .order("entry_date", { ascending: false })
          .order("entry_number", { ascending: false })
          .limit(limit);
        if (opts.status === "draft" || opts.status === "posted") query = query.eq("status", opts.status);
        if (opts.fromDate) query = query.gte("entry_date", opts.fromDate);
        if (opts.toDate) query = query.lte("entry_date", opts.toDate);
        const { data, error } = await query;
        if (error) throw error;
        const entries = Array.isArray(data) ? data : [];
        if (!entries.length) return [];
        const ids = entries.map(entry => entry.id);
        const { data: lines, error: linesError } = await client.from(TABLES.journalLines)
          .select(COLUMNS.journalLines)
          .eq("organization_id", organizationId)
          .in("journal_entry_id", ids)
          .order("line_number");
        if (linesError) throw linesError;
        const grouped = new Map();
        for (const line of (lines || [])) {
          if (!grouped.has(line.journal_entry_id)) grouped.set(line.journal_entry_id, []);
          grouped.get(line.journal_entry_id).push(line);
        }
        return entries.map(entry => Object.assign({}, entry, { lines: grouped.get(entry.id) || [] }));
      },

      async listPurchaseInvoices(organizationId, options) {
        if (!organizationId) throw new Error("organizationId is required.");
        const identity = await requireIdentity(organizationId);
        if (!["owner", "admin", "accountant"].includes(String(identity.membership.role || "").toLowerCase())) {
          throw new Error("Finance role required to read purchase invoices.");
        }
        const opts = options || {};
        const limit = Math.max(1, Math.min(200, Number(opts.limit) || 50));
        let query = client.from(TABLES.purchaseInvoices).select(COLUMNS.purchaseInvoices)
          .eq("organization_id", organizationId)
          .order("invoice_date", { ascending: false })
          .order("created_at", { ascending: false })
          .limit(limit);
        if (opts.fromDate) query = query.gte("invoice_date", opts.fromDate);
        if (opts.toDate) query = query.lte("invoice_date", opts.toDate);
        if (opts.supplierId) query = query.eq("supplier_id", opts.supplierId);
        const { data, error } = await query;
        if (error) throw error;
        const invoices = Array.isArray(data) ? data : [];
        if (!invoices.length) return [];
        const ids = invoices.map(invoice => invoice.id);
        const { data: lines, error: linesError } = await client.from(TABLES.purchaseInvoiceLines)
          .select(COLUMNS.purchaseInvoiceLines)
          .eq("organization_id", organizationId)
          .in("purchase_invoice_id", ids)
          .order("line_number");
        if (linesError) throw linesError;
        const grouped = new Map();
        for (const line of (lines || [])) {
          if (!grouped.has(line.purchase_invoice_id)) grouped.set(line.purchase_invoice_id, []);
          grouped.get(line.purchase_invoice_id).push(line);
        }
        return invoices.map(invoice => Object.assign({}, invoice, {
          lines: grouped.get(invoice.id) || []
        }));
      },

      async getReadiness(organizationId) {
        const workspace = await this.loadWorkspace(organizationId);
        return {
          organizationId,
          counts: {
            farms: workspace.farms.length,
            sheds: workspace.sheds.length,
            cycles: workspace.cycles.length,
            dailyLogs: workspace.dailyLogs.length,
            accounts: workspace.accounts.length,
            periods: workspace.periods.length,
            partners: workspace.partners.length,
            suppliers: workspace.suppliers.length,
            customers: workspace.customers.length,
            warehouses: workspace.warehouses.length,
            inventoryItems: workspace.inventoryItems.length,
            stockMovements: workspace.stockMovements.length
          },
          readOnly: true,
          writesEnabled: false
        };
      }
    });
  }

  root.SupabaseDataLayer = Object.freeze({ create, tables: TABLES });
})(typeof window !== "undefined" ? window : globalThis);

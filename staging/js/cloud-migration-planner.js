/* Mar3y ERP — Local-to-cloud migration preview (read-only).
 * Whitelists operational collections and validates local references before any future sync.
 * Never exports users, passwords, PINs, settings, or arbitrary localStorage data.
 */
(function (root) {
  "use strict";

  const SOURCE = "mar3y-erp-local-v7";
  const COLLECTIONS = Object.freeze([
    "cycles", "partners", "suppliers", "customers", "warehouses", "items",
    "purchases", "sales", "expenses", "revenues", "partnerTx", "partnerLoans",
    "stockTransfers", "stockTx", "treasuries", "treasuryTx", "banks", "bankTx",
    "partyPayments", "dailyLabor"
  ]);
  const DEFERRED = Object.freeze([
    "purchases", "sales", "expenses", "revenues", "partnerTx", "partnerLoans",
    "stockTransfers", "treasuryTx", "bankTx", "partyPayments", "dailyLabor"
  ]);

  function list(value) {
    return Array.isArray(value) ? value : [];
  }

  function hasValue(value) {
    return value !== null && value !== undefined && String(value).trim() !== "";
  }

  function isPositive(value) {
    const number = Number(value);
    return Number.isFinite(number) && number > 0;
  }

  function validDate(value) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value || ""))) return false;
    const parsed = new Date(value + "T00:00:00Z");
    return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
  }

  function addIssue(target, code, path, message) {
    target.push({ code, path, message });
  }

  function preview(db) {
    const source = db && typeof db === "object" && !Array.isArray(db) ? db : {};
    const errors = [];
    const warnings = [];
    const records = Object.create(null);
    const ids = Object.create(null);
    const counts = Object.create(null);

    for (const key of COLLECTIONS) {
      records[key] = list(source[key]);
      counts[key] = records[key].length;
      ids[key] = new Map();
      records[key].forEach((record, index) => {
        const path = key + "[" + index + "]";
        if (!record || typeof record !== "object" || Array.isArray(record)) {
          addIssue(errors, "invalid_record", path, "السجل ليس كائناً صالحاً.");
          return;
        }
        if (!hasValue(record.id)) {
          addIssue(errors, "missing_id", path, "السجل لا يحتوي على معرّف محلي.");
          return;
        }
        const id = String(record.id);
        if (ids[key].has(id)) {
          addIssue(errors, "duplicate_id", path, "المعرّف المحلي مكرر داخل نفس المجموعة.");
        } else {
          ids[key].set(id, record);
        }
      });
    }

    function requireReference(collection, id, path, field) {
      if (!hasValue(id)) return;
      if (!ids[collection].has(String(id))) {
        addIssue(errors, "broken_reference", path + "." + field,
          "مرجع " + collection + " غير موجود: " + String(id));
      }
    }

    function validateDateCollection(collection) {
      records[collection].forEach((record, index) => {
        if (hasValue(record.date) && !validDate(record.date)) {
          addIssue(errors, "invalid_date", collection + "[" + index + "].date", "التاريخ غير صالح أو ليس بصيغة YYYY-MM-DD.");
        }
      });
    }

    for (const key of ["purchases", "sales", "expenses", "revenues", "partnerTx", "partnerLoans", "partyPayments", "treasuryTx", "bankTx", "dailyLabor", "stockTx", "stockTransfers"]) {
      validateDateCollection(key);
    }

    records.purchases.forEach((purchase, index) => {
      const path = "purchases[" + index + "]";
      requireReference("suppliers", purchase.supplierId, path, "supplierId");
      requireReference("cycles", purchase.cycleId, path, "cycleId");
      requireReference("warehouses", purchase.warehouseId, path, "warehouseId");
      if (!Array.isArray(purchase.items) || purchase.items.length === 0) {
        addIssue(errors, "empty_purchase", path + ".items", "فاتورة الشراء لا تحتوي على أصناف.");
      } else {
        purchase.items.forEach((line, lineIndex) => {
          const linePath = path + ".items[" + lineIndex + "]";
          requireReference("items", line && line.itemId, linePath, "itemId");
          if (!line || !isPositive(line.qty)) addIssue(errors, "invalid_quantity", linePath + ".qty", "كمية الصنف يجب أن تكون أكبر من صفر.");
          if (!line || !Number.isFinite(Number(line.unitPrice)) || Number(line.unitPrice) < 0) {
            addIssue(errors, "invalid_unit_price", linePath + ".unitPrice", "سعر الوحدة غير صالح.");
          }
          if (line) {
            const itemRecord = hasValue(line.itemId) ? ids.items.get(String(line.itemId)) : null;
            requireReference("warehouses", line.warehouseId || purchase.warehouseId || (itemRecord && itemRecord.warehouseId), linePath, "warehouseId");
          }
        });
      }
      if (hasValue(purchase.invNo)) {
        // Invoice numbers are checked separately within purchase documents below.
      }
    });

    records.sales.forEach((sale, index) => {
      const path = "sales[" + index + "]";
      requireReference("customers", sale.customerId, path, "customerId");
      requireReference("cycles", sale.cycleId, path, "cycleId");
      if (hasValue(sale.birdsCount) && (!Number.isInteger(Number(sale.birdsCount)) || Number(sale.birdsCount) < 0)) {
        addIssue(errors, "invalid_bird_count", path + ".birdsCount", "عدد الطيور يجب أن يكون عدداً صحيحاً غير سالب.");
      }
      if (hasValue(sale.totalWeightKg) && (!Number.isFinite(Number(sale.totalWeightKg)) || Number(sale.totalWeightKg) < 0)) {
        addIssue(errors, "invalid_weight", path + ".totalWeightKg", "الوزن الإجمالي غير صالح.");
      }
    });

    for (const key of ["expenses", "revenues", "partnerTx", "partnerLoans", "partyPayments", "dailyLabor"]) {
      records[key].forEach((record, index) => {
        const field = key === "dailyLabor" ? "amount" : "amount";
        if (hasValue(record[field]) && (!Number.isFinite(Number(record[field])) || Number(record[field]) < 0)) {
          addIssue(errors, "invalid_amount", key + "[" + index + "]." + field, "القيمة المالية سالبة أو غير رقمية.");
        }
        if (["expenses", "revenues", "partnerTx", "partnerLoans", "partyPayments"].includes(key) && !isPositive(record.amount)) {
          addIssue(errors, "non_positive_amount", key + "[" + index + "].amount", "المبلغ يجب أن يكون أكبر من صفر.");
        }
      });
    }

    records.expenses.forEach((record, index) => {
      const path = "expenses[" + index + "]";
      requireReference("cycles", record.cycleId, path, "cycleId");
      requireReference("partners", record.partnerId, path, "partnerId");
    });
    records.revenues.forEach((record, index) => requireReference("cycles", record.cycleId, "revenues[" + index + "]", "cycleId"));
    records.partnerTx.forEach((record, index) => requireReference("partners", record.partnerId, "partnerTx[" + index + "]", "partnerId"));
    records.partnerLoans.forEach((record, index) => requireReference("partners", record.partnerId, "partnerLoans[" + index + "]", "partnerId"));

    records.partyPayments.forEach((record, index) => {
      const path = "partyPayments[" + index + "]";
      if (record.partyType === "supplier") requireReference("suppliers", record.partyId, path, "partyId");
      else if (record.partyType === "customer") requireReference("customers", record.partyId, path, "partyId");
      else addIssue(errors, "invalid_party_type", path + ".partyType", "نوع الطرف يجب أن يكون supplier أو customer.");
      requireReference("partners", record.partnerId, path, "partnerId");
    });

    records.stockTx.forEach((movement, index) => {
      const path = "stockTx[" + index + "]";
      requireReference("items", movement.itemId, path, "itemId");
      requireReference("warehouses", movement.warehouseId, path, "warehouseId");
      requireReference("cycles", movement.cycleId, path, "cycleId");
      if (!isPositive(movement.qty)) addIssue(errors, "invalid_stock_quantity", path + ".qty", "كمية حركة المخزون يجب أن تكون أكبر من صفر.");
      if (hasValue(movement.unitCost) && (!Number.isFinite(Number(movement.unitCost)) || Number(movement.unitCost) < 0)) {
        addIssue(errors, "invalid_stock_cost", path + ".unitCost", "تكلفة الوحدة غير صالحة.");
      }
      if (!["in", "out"].includes(movement.direction)) addIssue(errors, "invalid_stock_direction", path + ".direction", "اتجاه حركة المخزون غير معروف.");
    });

    records.stockTransfers.forEach((transfer, index) => {
      const path = "stockTransfers[" + index + "]";
      requireReference("items", transfer.itemId, path, "itemId");
      requireReference("warehouses", transfer.fromWarehouseId, path, "fromWarehouseId");
      requireReference("warehouses", transfer.toWarehouseId, path, "toWarehouseId");
      if (!isPositive(transfer.qty)) addIssue(errors, "invalid_transfer_quantity", path + ".qty", "كمية التحويل يجب أن تكون أكبر من صفر.");
      if (transfer.fromWarehouseId && transfer.fromWarehouseId === transfer.toWarehouseId) {
        addIssue(errors, "same_transfer_warehouse", path, "مخزن الصرف والاستلام لا يمكن أن يكونا نفس المخزن.");
      }
    });

    records.treasuryTx.forEach((movement, index) => {
      requireReference("treasuries", movement.treasuryId, "treasuryTx[" + index + "]", "treasuryId");
      if (hasValue(movement.amount) && (!Number.isFinite(Number(movement.amount)) || Number(movement.amount) <= 0)) {
        addIssue(errors, "invalid_cash_amount", "treasuryTx[" + index + "].amount", "مبلغ حركة الخزنة يجب أن يكون أكبر من صفر.");
      }
    });
    records.bankTx.forEach((movement, index) => {
      requireReference("banks", movement.bankId, "bankTx[" + index + "]", "bankId");
      if (hasValue(movement.amount) && (!Number.isFinite(Number(movement.amount)) || Number(movement.amount) <= 0)) {
        addIssue(errors, "invalid_bank_amount", "bankTx[" + index + "].amount", "مبلغ حركة البنك يجب أن يكون أكبر من صفر.");
      }
    });
    records.dailyLabor.forEach((record, index) => {
      requireReference("cycles", record.cycleId, "dailyLabor[" + index + "]", "cycleId");
    });

    records.purchases.forEach((purchase, index) => {
      const path = "purchases[" + index + "]";
      if (hasValue(purchase.total) && Array.isArray(purchase.items)) {
        const computed = purchase.items.reduce((sum, line) => sum + (Number(line && line.qty) * Number(line && line.unitPrice)), 0);
        if (!Number.isFinite(computed) || Math.abs(computed - Number(purchase.total)) > 0.02) {
          addIssue(errors, "purchase_total_mismatch", path + ".total", "إجمالي الفاتورة لا يساوي مجموع كميات وأسعار الأصناف.");
        }
      }
      if (hasValue(purchase.total) && hasValue(purchase.paid) && hasValue(purchase.remaining)) {
        if (Math.abs(Number(purchase.paid) + Number(purchase.remaining) - Number(purchase.total)) > 0.02 ||
            Number(purchase.paid) < 0 || Number(purchase.remaining) < 0) {
          addIssue(errors, "purchase_balance_mismatch", path, "المدفوع والمتبقي لا يساويان إجمالي الفاتورة.");
        }
      }
    });
    records.sales.forEach((sale, index) => {
      const path = "sales[" + index + "]";
      if (hasValue(sale.total) && hasValue(sale.paid) && hasValue(sale.remaining)) {
        if (Math.abs(Number(sale.paid) + Number(sale.remaining) - Number(sale.total)) > 0.02 ||
            Number(sale.paid) < 0 || Number(sale.remaining) < 0) {
          addIssue(errors, "sale_balance_mismatch", path, "المدفوع والمتبقي لا يساويان إجمالي فاتورة البيع.");
        }
      }
    });

    for (const key of ["purchases", "sales"]) {
      const seen = new Map();
      records[key].forEach((record, index) => {
        if (!hasValue(record.invNo)) return;
        const number = String(record.invNo).trim().toLowerCase();
        if (seen.has(number)) {
          addIssue(errors, "duplicate_invoice_number", key + "[" + index + "].invNo", "رقم الفاتورة مكرر: " + String(record.invNo));
        } else seen.set(number, index);
      });
    }

    for (const key of DEFERRED) {
      if (records[key].length) {
        addIssue(warnings, "cloud_schema_pending", key,
          "توجد سجلات محلية في هذا القسم، لكن مخطط المستندات/القيود السحابية المقابل لم يكتمل بعد.");
      }
    }

    if (source.users && list(source.users).length) {
      addIssue(warnings, "local_users_excluded", "users", "تم استبعاد المستخدمين المحليين وكلمات المرور وبيانات الدخول من معاينة الترحيل.");
    }

    return {
      source: SOURCE,
      sourceSchemaVersion: Number(source.schemaVersion) || null,
      counts,
      totalRecords: Object.values(counts).reduce((sum, value) => sum + value, 0),
      errors,
      warnings,
      validLocalData: errors.length === 0,
      syncReady: false,
      writesEnabled: false,
      excludedCollections: ["users", "settings", "auditLogs", "chequesIn", "chequesOut", "fixedAssets", "employees"],
      note: "هذه معاينة تحقق محلية فقط؛ لا تُرسل بيانات إلى Supabase ولا تنشئ أو تعدّل سجلات."
    };
  }

  root.CloudMigrationPlanner = Object.freeze({ preview, source: SOURCE, collections: COLLECTIONS });
  if (typeof module !== "undefined" && module.exports) module.exports = root.CloudMigrationPlanner;
})(typeof window !== "undefined" ? window : globalThis);

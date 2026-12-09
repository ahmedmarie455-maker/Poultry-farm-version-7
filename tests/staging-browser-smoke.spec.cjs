const { test, expect } = require("@playwright/test");

test("Staging mode loads the application shell without JavaScript exceptions", async ({ page }) => {
  const pageErrors = [];
  const supabaseHosts = [];

  page.on("pageerror", error => pageErrors.push(error.message));
  page.on("request", request => {
    try {
      const url = new URL(request.url());
      if (url.hostname.endsWith(".supabase.co")) supabaseHosts.push(url.hostname);
    } catch (_) {}
  });

  await page.goto("/staging/?backend=staging", { waitUntil: "domcontentloaded" });

  await expect(page).toHaveTitle(/^\[STAGING\]/);
  await expect(page.locator("#environment-banner")).toBeVisible();
  await expect(page.locator("#login-screen")).toBeVisible();
  await expect(page.locator("#login-user")).toBeVisible();
  await expect(page.locator("#login-pass")).toBeVisible();
  await expect(page.locator("#btn-login-submit")).toBeVisible();

  await page.waitForFunction(() => Boolean(window.supabase && window.supabase.createClient));

  expect([...new Set(supabaseHosts)]).toEqual(
    supabaseHosts.length ? ["kdzuqqxrykbugpovvbgj.supabase.co"] : []
  );
  expect(pageErrors).toEqual([]);
});

test("Staging owner can sign in and load the cloud purchases workspace without creating records", async ({ page }) => {
  test.setTimeout(120_000);
  const email = process.env.STAGING_E2E_EMAIL;
  const password = process.env.STAGING_E2E_PASSWORD;
  test.skip(!email || !password, "Set STAGING_E2E_EMAIL and STAGING_E2E_PASSWORD GitHub Actions secrets to enable the authenticated Staging browser journey.");

  const pageErrors = [];
  const supabaseHosts = [];
  const restWriteRequests = [];

  page.on("pageerror", error => pageErrors.push(error.message));
  page.on("request", request => {
    try {
      const url = new URL(request.url());
      if (url.hostname.endsWith(".supabase.co")) supabaseHosts.push(url.hostname);
      if (url.pathname.startsWith("/rest/v1/") && request.method() !== "GET") {
        restWriteRequests.push({ method: request.method(), path: url.pathname });
      }
    } catch (_) {}
  });

  await page.goto("/staging/?backend=staging", { waitUntil: "domcontentloaded" });
  await expect(page).toHaveTitle(/^\[STAGING\]/);
  await page.waitForFunction(async () => {
    const registrations = await navigator.serviceWorker.getRegistrations();
    return registrations.some(reg =>
      reg.scope.endsWith("/staging/") &&
      (reg.active?.scriptURL || reg.installing?.scriptURL || "").endsWith("/staging/sw.js")
    );
  });
  await expect(page.locator("#environment-banner")).toBeVisible();
  await page.locator("#login-user").fill(email);
  await page.locator("#login-pass").fill(password);
  await page.locator("#btn-login-submit").click();

  await expect(page.locator("#login-screen")).toBeHidden({ timeout: 45_000 });
  await expect(page.locator("#app-shell")).toBeVisible();
  await expect(page.locator("#sb-user-role")).not.toBeEmpty();

  const purchasesNav = page.locator("#sidebar-nav .nav-item").filter({ hasText: "المشتريات" }).first();
  await expect(purchasesNav).toBeVisible();
  await purchasesNav.click();
  await expect(page.locator("#main-content")).toContainText("المشتريات السحابية");

  await page.getByRole("button", { name: "تحميل بيانات Staging" }).click();
  await expect(page.locator("#main-content")).toContainText("الموردون:", { timeout: 30_000 });
  await expect(page.locator("#main-content")).toContainText("سجل فواتير الشراء");
  await expect(page.locator("#main-content")).toContainText("Supabase");
  await expect(page.locator("#main-content")).toContainText("سعات العنابر");
  await expect(page.locator("#main-content")).toContainText("دورات الإنتاج السحابية");
  await expect(page.locator("#main-content")).toContainText("لا توجد عنابر مسجلة");
  await expect(page.locator("#main-content")).toContainText("لا توجد دورات سحابية");

  // Exercise both new Staging modals with an in-memory fixture only.
  // No farm, shed, cycle, or business transaction is inserted into Supabase.
  const modalFixture = await page.evaluate(() => {
    const shedId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
    const cycleId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
    CloudPurchasesUI.workspace = {
      ...CloudPurchasesUI.workspace,
      sheds: [{
        id: shedId, farm_id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
        code: "QA-SHED", name: "QA Shed", capacity_birds: 10000, is_active: true
      }],
      cycles: [{
        id: cycleId, shed_id: shedId, cycle_code: "QA-CYCLE", breed: "Cobb",
        status: "planned", planned_start_date: "2026-12-08",
        initial_birds: 2500, planned_birds: 2500, actual_initial_birds: null
      }]
    };
    Views._openCloudShedCapacityModal(shedId);
    const capacity = {
      title: document.getElementById("modal-title")?.textContent,
      value: document.getElementById("cloud-shed-capacity")?.value
    };
    UI.closeModal();
    Views._openCloudCycleStartModal(cycleId);
    return {
      capacity,
      cycleTitle: document.getElementById("modal-title")?.textContent,
      actualBirdsInput: Boolean(document.getElementById("cloud-cycle-actual-birds")),
      actualDateInput: Boolean(document.getElementById("cloud-cycle-start-date")),
      plannedIsInformational: document.getElementById("modal-body")?.textContent.includes("العدد المخطط لا يقيّدك"),
      actualInputMin: document.getElementById("cloud-cycle-actual-birds")?.min
    };
  });
  expect(modalFixture.capacity).toEqual({ title: "تعديل سعة العنبر", value: "10000" });
  expect(modalFixture.cycleTitle).toBe("بدء دورة الإنتاج");
  expect(modalFixture.actualBirdsInput).toBe(true);
  expect(modalFixture.actualDateInput).toBe(true);
  expect(modalFixture.plannedIsInformational).toBe(true);
  expect(modalFixture.actualInputMin).toBe("1");
  await expect(page.locator("#cloud-cycle-actual-birds")).toBeVisible();

  // Exercise both save callbacks with mocked service methods. This verifies
  // form values and refresh/invalidation behavior without issuing REST writes.
  const saveFlow = await page.evaluate(async () => {
    const shedId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
    const cycleId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
    const originalCapacityUpdate = AuthService.updateCloudShedCapacity;
    const originalCycleStart = AuthService.startCloudProductionCycle;
    const originalReload = Views._loadCloudPurchases;
    const captured = { capacity: null, cycle: null, refreshes: 0 };
    AuthService.updateCloudShedCapacity = async (...args) => { captured.capacity = args; return { id: shedId }; };
    AuthService.startCloudProductionCycle = async (...args) => { captured.cycle = args; return { id: cycleId, status: "active" }; };
    Views._loadCloudPurchases = async () => { captured.refreshes += 1; };
    try {
      CloudPurchasesUI.workspace = {
        ...CloudPurchasesUI.workspace,
        sheds: [{ id: shedId, farm_id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc", code: "QA-SHED", name: "QA Shed", capacity_birds: 10000, is_active: true }],
        cycles: [{ id: cycleId, shed_id: shedId, cycle_code: "QA-CYCLE", breed: "Cobb", status: "planned", planned_start_date: "2026-12-08", initial_birds: 2500, planned_birds: 2500, actual_initial_birds: null }]
      };
      Views._openCloudShedCapacityModal(shedId);
      document.getElementById("cloud-shed-capacity").value = "12000";
      await Views._saveCloudShedCapacity(shedId);
      const invalidatedAfterCapacity = CloudPurchasesUI.loaded === false && CloudPurchasesUI.workspace === null;

      CloudPurchasesUI.workspace = {
        ...CloudPurchasesUI.workspace,
        sheds: [{ id: shedId, farm_id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc", code: "QA-SHED", name: "QA Shed", capacity_birds: 12000, is_active: true }],
        cycles: [{ id: cycleId, shed_id: shedId, cycle_code: "QA-CYCLE", breed: "Cobb", status: "planned", planned_start_date: "2026-12-08", initial_birds: 2500, planned_birds: 2500, actual_initial_birds: null }]
      };
      Views._openCloudCycleStartModal(cycleId);
      document.getElementById("cloud-cycle-start-date").value = "2026-12-08";
      document.getElementById("cloud-cycle-actual-birds").value = "3000";
      await Views._saveCloudCycleStart(cycleId);
      const invalidatedAfterCycle = CloudPurchasesUI.loaded === false && CloudPurchasesUI.workspace === null;
      return { ...captured, invalidatedAfterCapacity, invalidatedAfterCycle };
    } finally {
      AuthService.updateCloudShedCapacity = originalCapacityUpdate;
      AuthService.startCloudProductionCycle = originalCycleStart;
      Views._loadCloudPurchases = originalReload;
      UI.closeModal();
    }
  });
  expect(saveFlow.capacity).toEqual(["aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", 12000]);
  expect(saveFlow.cycle).toEqual(["bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", "2026-12-08", 3000]);
  expect(saveFlow.refreshes).toBe(2);
  expect(saveFlow.invalidatedAfterCapacity).toBe(true);
  expect(saveFlow.invalidatedAfterCycle).toBe(true);
  expect(restWriteRequests).toEqual([]);

  const farmManagerView = await page.evaluate(() => {
    const originalUser = AuthService.currentUser;
    const originalWorkspace = CloudPurchasesUI.workspace;
    const originalInvoices = CloudPurchasesUI.invoices;
    const originalLoaded = CloudPurchasesUI.loaded;
    try {
      AuthService.currentUser = AuthService._userFromMembership(
        { id: "dddddddd-dddd-4ddd-8ddd-dddddddddddd", email: "farm-manager@example.invalid" },
        { id: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee", organization_id: originalUser.organizationId,
          user_id: "dddddddd-dddd-4ddd-8ddd-dddddddddddd", display_name: "QA Farm Manager",
          role: "farm_manager", is_active: true }
      );
      App.renderNav();
      const navLabel = [...document.querySelectorAll("#sidebar-nav .nav-item")]
        .map(node => node.textContent.trim())
        .find(label => label.includes("إدارة الدورات السحابية")) || "";
      const canViewPurchases = AuthService.can("view", "purchases");
      CloudPurchasesUI.workspace = {
        membership: { display_name: "QA Farm Manager", role: "farm_manager" },
        user: { email: "qa@example.invalid" },
        sheds: [{ id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", name: "QA Shed", code: "QA-SHED", capacity_birds: 10000, is_active: true }],
        cycles: [{ id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", shed_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
          cycle_code: "QA-CYCLE", status: "planned", planned_birds: 2500, initial_birds: 2500, actual_initial_birds: null }]
      };
      CloudPurchasesUI.invoices = [];
      CloudPurchasesUI.loaded = true;
      const html = CloudPurchasesUI.render();
      return {
        navLabel,
        canViewPurchases,
        hasShedCapacity: html.includes("سعات العنابر"),
        hasCycleStart: html.includes("دورات الإنتاج السحابية") && html.includes("بدء الدورة"),
        hidesFinancialInvoices: !html.includes("سجل فواتير الشراء") && !html.includes("إجمالي الفواتير المعروضة"),
        canOpenCycleStart: html.includes("_openCloudCycleStartModal")
      };
    } finally {
      AuthService.currentUser = originalUser;
      CloudPurchasesUI.workspace = originalWorkspace;
      CloudPurchasesUI.invoices = originalInvoices;
      CloudPurchasesUI.loaded = originalLoaded;
      App.renderNav();
    }
  });
  expect(farmManagerView.canViewPurchases).toBe(true);
  expect(farmManagerView.navLabel).toContain("إدارة الدورات السحابية");
  expect(farmManagerView.hasShedCapacity).toBe(true);
  expect(farmManagerView.hasCycleStart).toBe(true);
  expect(farmManagerView.hidesFinancialInvoices).toBe(true);
  expect(farmManagerView.canOpenCycleStart).toBe(true);

  const allocationQa = await page.evaluate(async () => {
    const all = await QAEngine.runAll();
    return all.filter(x =>
      x.name.includes("التأمين المسترد مساهمة رأسمالية") ||
      x.name.includes("إغلاق الدورة يحفظ لقطة توزيع") ||
      x.name.includes("منع توزيع أرباح دورة قبل مراجعة المصروفات العامة") ||
      x.name.includes("معاينة الإغلاق تعرض التوزيع") ||
      x.name.includes("رفض رد رأس مال يتجاوز الرصيد المتبقي") ||
      x.name.includes("رفض حركات بتاريخ خارج فترة الدورة") ||
      x.name.includes("منع إغلاق دورة بها طيور حية") ||
      x.name.includes("اتزان المركز المالي بعد الإهلاك ومسحوبات الأرباح") ||
      x.name.includes("تقرير الشركاء يستخدم لقطات الإغلاق المعلقة") ||
      x.name.includes("مصروف OPEX المرتبط بالدورة") ||
      x.name.includes("العمالة العامة غير المرتبطة بدورة") ||
      x.name.includes("مصروفات التأسيس والمعدات السابقة لأول دورة") ||
      x.name.includes("التكاليف العامة المستقبلية لا تعطل إغلاق الدورة") ||
      x.name.includes("اليومية دون خصم مخزن تتطلب تكلفة علف يدوية") ||
      x.name.includes("رفض تحصيل فاتورة بيع بأكثر من إجماليها دون أثر نقدي") ||
      x.name.includes("منع حذف أو تقليل فاتورة شراء تسببت في استهلاك مخزونها") ||
      x.name.includes("منع نقل أو تعديل فاتورة بيع من دورة مغلقة") ||
      x.name.includes("رفض سداد فاتورة شراء بأكثر من إجماليها دون أثر نقدي أو مخزني") ||
      x.name.includes("كشف حساب العميل والمورد مرتب زمنياً") ||
      x.name.includes("منع حذف عميل أو مورد مرتبط بحركات مالية") ||
      x.name.includes("تكلفة MWAC تحترم ترتيب الوارد والصرف في نفس اليوم") ||
      x.name.includes("الأصل المستبعد لا يعاد احتساب CAPEX المرتبط به") ||
      x.name.includes("الذمم غير المسندة لطرف تظهر في المركز المالي") ||
      x.name.includes("الدفعات غير المسندة لا تُخصم من ذمم مجهولة الهوية") ||
      x.name.includes("منع تسجيل حركات مالية ومخزنية بتاريخ مستقبلي") ||
      x.name.includes("رفض تحصيل العميل كتمويل مباشر من شريك") ||
      x.name.includes("رفض دفعة لطرف غير موجود") ||
      x.name.includes("رفض مبلغ سداد شراء سالب") ||
      x.name.includes("تعديل فاتورة شراء يستبدل حركة المخزون والسداد") ||
      x.name.includes("حذف فاتورة شراء يعكس المخزون والخزنة") ||
      x.name.includes("تعديل فاتورة بيع يستبدل التحصيل ولا يكرره") ||
      x.name.includes("حذف فاتورة بيع يعكس التحصيل") ||
      x.name.includes("التحصيل البنكي يُسجل في الحساب البنكي المحدد فقط") ||
      x.name.includes("رفض تسجيل حركة بنكية دون حساب صالح") ||
      x.name.includes("رفض تسجيل حركة خزنة بحساب غير موجود") ||
      x.name.includes("V7.18: منع حذف صنف مرتبط بحركات المخزون أو الدورة أو التشغيلات") ||
      x.name.includes("V7.19: منع حذف شريك له مساهمات أو قروض أو قيود تاريخية") ||
      x.name.includes("الحركات اليدوية للخزنة والبنك تتحقق من التاريخ والحساب وتحفظ ذرياً") ||
      x.name.includes("إضافة عميل ومورد تحفظ الأرصدة الافتتاحية الموجبة والسالبة ذرياً") ||
      x.name.includes("التأمين المسترد يعالج مسار الدفع المباشر والخزنة والبنك دون ازدواج") ||
      x.name.includes("التعديل بمعرف غير موجود لا ينشئ سجلاً جديداً ولا يترك أثراً جانبياً") ||
      x.name.includes("دفعات الأطراف تطبّع المبالغ إلى القرش وتطابق دفاتر الطرف والبنك ورأس المال") ||
      x.name.includes("المركز المالي يعرض التأمين المسترد كأصل وقروض الشركاء كالتزام") ||
      x.name.includes("تقرير المخزون يطابق MWAC لكل مخزن وتقرير الربح يوضح طبيعته الإدارية") ||
      x.name.includes("توريد المخزون يصحح الرصيد السالب التاريخي دون تضخيم MWAC") ||
      x.name.includes("الحركات المالية تقرّب للقرش وتعديل سداد قرض الشريك يحسب الرصيد دون ازدواج") ||
      x.name.includes("فواتير الشراء المرتبطة بالدورة تحترم فترة التشغيل وقفل الإغلاق") ||
      x.name.includes("فاتورة شراء متعددة البنود وتعديلها يبدلان المخزون وحركة السداد دون ازدواج") ||
      x.name.includes("فاتورة البيع المرتبطة بدورة ترفض تاريخاً خارج الفترة دون آثار مالية") ||
      x.name.includes("تعديل فاتورة البيع يتحقق من الدورة الجديدة قبل استبدال آثار التحصيل") ||
      x.name.includes("تعديل فاتورة البيع لا يتجاوز قفل الدورة القديمة بتغيير رابط الدورة") ||
      x.name.includes("V7.21: توحيد المتبقي في فواتير البيع والشراء مع كشف الحساب والميزانية") ||
      x.name.includes("V7.17: الدفع المباشر من الشريك يقتصر على المدفوعات الصادرة ولا يسجل تحصيلاً كزيادة رأس مال")
    );
  });
  expect(allocationQa).toHaveLength(53);
  expect(allocationQa.filter(x => !x.pass)).toEqual([]);

  const settingsNav = page.locator("#sidebar-nav .nav-item").filter({ hasText: "الإعدادات وفحص QA" }).first();
  await expect(settingsNav).toBeVisible();
  await settingsNav.click();
  await expect(page.locator("#main-content")).toContainText("المزامنة السحابية");
  await expect(page.getByRole("button", { name: /اختبار الاتصال/ })).toBeVisible();

  expect([...new Set(supabaseHosts)]).toEqual(["kdzuqqxrykbugpovvbgj.supabase.co"]);
  expect(restWriteRequests).toEqual([]);
  expect(pageErrors).toEqual([]);
});

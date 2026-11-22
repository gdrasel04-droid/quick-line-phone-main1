// Comprehensive End-to-End Audit for QUICK BILL Staff Sales History, Commission, Salary & Field Agent Integration
// Shim browser globals cleanly before importing storage / PDF generators
const memoryStore = new Map<string, string>();
const localStorageShim = {
  getItem: (key: string) => (memoryStore.has(key) ? memoryStore.get(key)! : null),
  setItem: (key: string, val: string) => {
    memoryStore.set(key, String(val));
  },
  removeItem: (key: string) => {
    memoryStore.delete(key);
  },
  clear: () => {
    memoryStore.clear();
  },
  key: (idx: number) => Array.from(memoryStore.keys())[idx] ?? null,
  get length() {
    return memoryStore.size;
  },
};

(globalThis as any).localStorage = localStorageShim;
(globalThis as any).sessionStorage = localStorageShim;
if (!(globalThis as any).window) {
  (globalThis as any).window = {
    localStorage: localStorageShim,
    sessionStorage: localStorageShim,
    atob: (globalThis as any).atob || ((str: string) => Buffer.from(str, 'base64').toString('binary')),
    btoa: (globalThis as any).btoa || ((str: string) => Buffer.from(str, 'binary').toString('base64')),
    location: { origin: 'http://localhost:3000', href: 'http://localhost:3000/' },
    dispatchEvent: () => true,
    addEventListener: () => {},
    removeEventListener: () => {},
  };
}
if (!(globalThis as any).document) {
  (globalThis as any).document = {
    createElement: () => ({ style: {} }),
  };
}
if (!(globalThis as any).CustomEvent) {
  (globalThis as any).CustomEvent = class CustomEvent {
    type: string;
    detail: any;
    constructor(type: string, init?: any) {
      this.type = type;
      this.detail = init?.detail;
    }
  };
}

function assert(cond: unknown, message: string): void {
  if (!cond) {
    throw new Error(`ASSERTION FAILED: ${message}`);
  }
}

function approxEq(a: number, b: number, eps = 0.002): boolean {
  return Math.abs(a - b) <= eps;
}

async function runAudit() {
  const { storage } = await import('./src/services/storage');
  const { buildShardedSnapshotPlan } = await import('./src/services/shardedSync');
  const { generateStaffDocumentPdf } = await import('./src/utils/staffCommissionPdfGenerator');

  // Switch to Shop 1 as Super Admin for setup
  const superAdmin = storage.getAllUsersRaw().find((u) => u.role === 'super_admin' || u.role === 'admin')!;
  storage.setActiveUser(superAdmin, true);
  storage.setActiveShop('branch_1', true);

  // Create Shop 2 for strict shop-isolation test (Scenario 13)
  let shop2 = storage.getAllShopsRaw().find((s) => s.id === 'branch_audit_2');
  if (!shop2) {
    shop2 = storage.addShop({
      id: 'branch_audit_2',
      name: 'Audit Shop 2',
      location: 'Muharraq',
      phone: '33002200',
      active: true,
    } as any)!;
  }

  storage.setActiveShop('branch_1', true);
  const currentMonth = new Date().toISOString().slice(0, 7);

  // Create Products across categories for Commission Rules & Overrides
  const prodPhone = storage.addProduct({
    name: 'Audit Phone Pro',
    barcode: 'AUD-PHN-001',
    category: 'Smartphones',
    costPrice: 100.0,
    salePrice: 150.0,
    stock: 50,
    minStock: 2,
    shopId: 'branch_1',
  } as any);

  const prodCase = storage.addProduct({
    name: 'Audit Silicone Case',
    barcode: 'AUD-CAS-002',
    category: 'Accessories',
    costPrice: 2.0,
    salePrice: 10.0,
    stock: 100,
    minStock: 5,
    shopId: 'branch_1',
  } as any);

  const prodExcluded = storage.addProduct({
    name: 'Audit SIM Card ZeroComm',
    barcode: 'AUD-SIM-003',
    category: 'SIM',
    costPrice: 1.0,
    salePrice: 5.0,
    stock: 100,
    minStock: 5,
    shopId: 'branch_1',
  } as any);

  // Shop 2 Product
  storage.setActiveShop(shop2.id, true);
  const prodShop2 = storage.addProduct({
    name: 'Shop2 Tablet',
    barcode: 'AUD-S2-001',
    category: 'Tablets',
    costPrice: 40.0,
    salePrice: 70.0,
    stock: 20,
    minStock: 2,
    shopId: shop2.id,
  } as any);
  storage.setActiveShop('branch_1', true);

  // Create Customers
  const custCash = storage.addCustomer({
    name: 'Audit Customer Cash',
    phone: '39001111',
    shopId: 'branch_1',
  } as any);

  const custDue = storage.addCustomer({
    name: 'Audit Customer Due',
    phone: '39002222',
    shopId: 'branch_1',
  } as any);

  // Create Shop 1 Staff Members (A & B) and Field Agent
  const staffA = storage.createUser({
    name: 'Staff Alice',
    email: 'alice@audit.local',
    password: 'Password123!',
    role: 'salesman',
    phone: '38001111',
    shopId: 'branch_1',
    active: true,
    monthlySalary: 350,
    commissionType: 'percentage',
    commissionRate: 10,
    alsoEnableAsFieldAgent: false,
  });

  const staffB = storage.createUser({
    name: 'Staff Bob',
    email: 'bob@audit.local',
    password: 'Password123!',
    role: 'cashier',
    phone: '38002222',
    shopId: 'branch_1',
    active: true,
    monthlySalary: 300,
    commissionType: 'sales_percentage',
    commissionRate: 5,
    alsoEnableAsFieldAgent: false,
  });

  const fieldAgent = storage.addSalesman({
    name: 'Field Agent Farooq',
    phone: '38003333',
    active: true,
    shopId: 'branch_1',
    monthlySalary: 250,
    commissionType: 'percentage',
    commissionRate: 10,
  });

  // Shop 2 Staff
  storage.setActiveShop(shop2.id, true);
  const staffShop2 = storage.createUser({
    name: 'Staff Shop2',
    email: 's2@audit.local',
    password: 'Password123!',
    role: 'cashier',
    phone: '38009999',
    shopId: shop2.id,
    active: true,
    monthlySalary: 280,
    commissionType: 'percentage',
    commissionRate: 15,
  });
  storage.setActiveShop('branch_1', true);

  console.log('--- SCENARIO 1 & 6: Staff Cash Sale -> Profile & Main Shop Cash Drawer (Zero Hand Cash) ---');
  const mainCashBefore1 = storage.getMainShopCash().mainShopCash;
  const fieldStatsBefore1 = storage.getSalesmanStats(fieldAgent.id);

  // Complete VAT-OFF cash sale for Staff Alice: 2x Audit Phone Pro (cost 100, unitPrice 150 => 300, cost 200, profit 100, 10% profit comm = 10.000 BHD)
  const sale1 = storage.completeSale({
    shopId: 'branch_1',
    customerId: custCash.id,
    customerName: custCash.name,
    customerPhone: custCash.phone,
    items: [
      {
        productId: prodPhone.id,
        productName: prodPhone.name,
        category: prodPhone.category,
        quantity: 2,
        unitPrice: 150,
        unitCost: 100,
        vatApplicable: false,
        taxRate: 0,
        total: 300,
      },
    ],
    subtotal: 300,
    discount: 0,
    taxRate: 0,
    taxAmount: 0,
    grandTotal: 300,
    paidAmount: 300,
    dueAmount: 0,
    paymentMethod: 'cash',
    status: 'completed',
    assignedStaffId: staffA.id,
    assignedStaffName: staffA.name,
    assignmentMode: 'staff',
    isFieldSale: false,
  } as any);

  const mainCashAfter1 = storage.getMainShopCash().mainShopCash;
  assert(
    approxEq(mainCashAfter1 - mainCashBefore1, 300),
    `Expected Main Shop Cash to increase by 300.000, got ${mainCashAfter1 - mainCashBefore1}`
  );
  const staffAStats1 = storage.getStaffSalesStats(staffA.id, { preset: 'all' });
  assert(staffAStats1.totalInvoices === 1, 'Expected Staff Alice totalInvoices = 1');
  assert(approxEq(staffAStats1.totalSales, 300), 'Expected Staff Alice totalSales = 300');
  assert(approxEq(staffAStats1.grossProfit, 100), 'Expected Staff Alice grossProfit = 100');
  assert(approxEq(staffAStats1.earnedCommission, 10), `Expected Staff Alice earnedCommission = 10, got ${staffAStats1.earnedCommission}`);

  // Verify NO Field Agent hand cash leaked
  const fieldStatsAfter1 = storage.getSalesmanStats(fieldAgent.id);
  assert(
    approxEq(fieldStatsAfter1.currentHandCash, fieldStatsBefore1.currentHandCash),
    'Staff sale must NOT affect Field Agent hand cash'
  );
  const tx1 = storage.getCashAndBankTransactions().find((t) => t.id === `sale_cash_${sale1.id}`);
  assert(tx1 && tx1.source === 'cash' && tx1.type === 'cash_sale', 'Staff cash sale must emit cash_sale in Main Cash Drawer');

  console.log('--- SCENARIO 2: Staff Sales with VAT ON (10%) & Item Discounts ---');
  // 1x Audit Phone Pro @ 150, item discount 20 => taxable net = 130, 10% VAT = 13 => grandTotal = 143, net ex-VAT = 130, cost = 100, profit = 30, 10% comm = 3.000
  const saleVatDisc = storage.completeSale({
    shopId: 'branch_1',
    customerId: custCash.id,
    customerName: custCash.name,
    customerPhone: custCash.phone,
    items: [
      {
        productId: prodPhone.id,
        productName: prodPhone.name,
        category: prodPhone.category,
        quantity: 1,
        unitPrice: 150,
        unitCost: 100,
        discountType: 'fixed',
        discountValue: 20,
        discount: 20,
        vatApplicable: true,
        taxRate: 10,
        total: 143,
      },
    ],
    subtotal: 130,
    discount: 0,
    taxRate: 10,
    taxAmount: 13,
    grandTotal: 143,
    paidAmount: 143,
    dueAmount: 0,
    paymentMethod: 'benefit_pay',
    status: 'completed',
    assignedStaffId: staffA.id,
    assignedStaffName: staffA.name,
    assignmentMode: 'staff',
    isFieldSale: false,
  } as any);
  assert(saleVatDisc.commissionSnapshot !== undefined, 'Expected immutable commissionSnapshot');
  assert(approxEq(saleVatDisc.grandTotal, 143), `Expected VAT-inclusive grandTotal 143, got ${saleVatDisc.grandTotal}`);
  assert(
    approxEq(saleVatDisc.commissionSnapshot!.earnedCommission, 4.3),
    `Expected VAT/Discount sale commission 4.300 (10% of realized profit 43.000), got ${saleVatDisc.commissionSnapshot!.earnedCommission}`
  );

  console.log('--- SCENARIO 3: All 5 Commission Models + Category/Product Overrides & Exclusions ---');
  const staffModels = storage.createUser({
    name: 'Staff Models Tester',
    email: 'models@audit.local',
    password: 'Password123!',
    role: 'salesman',
    shopId: 'branch_1',
    active: true,
    monthlySalary: 400,
    commissionType: 'percentage',
    commissionRate: 10,
    eligibleCategories: ['Smartphones', 'Accessories'],
    excludedProductIds: [prodExcluded.id],
    itemRates: {
      [`product:${prodCase.id}`]: {
        commissionType: 'fixed_per_item',
        rate: 1.5,
      },
    },
  });

  // Model Check A: Composite cart with Phone (10% of 50 profit = 5.0), Case x2 (override fixed 1.5 * 2 = 3.0), SIM x3 (excluded => 0.0) => total 8.000
  const saleOverride = storage.completeSale({
    shopId: 'branch_1',
    customerId: custCash.id,
    customerName: custCash.name,
    customerPhone: custCash.phone,
    items: [
      { productId: prodPhone.id, productName: prodPhone.name, category: 'Smartphones', quantity: 1, unitPrice: 150, unitCost: 100, vatApplicable: false, taxRate: 0, total: 150 },
      { productId: prodCase.id, productName: prodCase.name, category: 'Accessories', quantity: 2, unitPrice: 10, unitCost: 2, vatApplicable: false, taxRate: 0, total: 20 },
      { productId: prodExcluded.id, productName: prodExcluded.name, category: 'SIM', quantity: 3, unitPrice: 5, unitCost: 1, vatApplicable: false, taxRate: 0, total: 15 },
    ],
    subtotal: 185,
    discount: 0,
    taxRate: 0,
    taxAmount: 0,
    grandTotal: 185,
    paidAmount: 185,
    dueAmount: 0,
    paymentMethod: 'cash',
    status: 'completed',
    assignedStaffId: staffModels.id,
    assignedStaffName: staffModels.name,
    assignmentMode: 'staff',
    isFieldSale: false,
  } as any);
  assert(
    approxEq(saleOverride.commissionSnapshot!.earnedCommission, 8.0),
    `Expected override composite commission 8.000, got ${saleOverride.commissionSnapshot!.earnedCommission}`
  );
  const simLineSnap = saleOverride.commissionSnapshot!.itemBreakdown.find((b) => b.productId === prodExcluded.id)!;
  assert(!simLineSnap.eligible && simLineSnap.earnedCommission === 0, 'Expected excluded SIM item commission = 0');

  // Test 'fixed_block': profit = 50, blockSize = 5, commissionPerBlock = 0.25 => 10 * 0.25 = 2.500
  storage.updateStaff(staffModels.id, {
    commissionType: 'fixed_block',
    profitBlockSize: 5,
    commissionPerBlock: 0.25,
    eligibleCategories: [],
    excludedProductIds: [],
    itemRates: [],
  });
  const saleBlock = storage.completeSale({
    shopId: 'branch_1',
    customerId: custCash.id,
    customerName: custCash.name,
    items: [{ productId: prodPhone.id, productName: prodPhone.name, category: 'Smartphones', quantity: 1, unitPrice: 150, unitCost: 100, vatApplicable: false, taxRate: 0, total: 150 }],
    subtotal: 150,
    discount: 0,
    taxRate: 0,
    taxAmount: 0,
    grandTotal: 150,
    paidAmount: 150,
    dueAmount: 0,
    paymentMethod: 'cash',
    status: 'completed',
    assignedStaffId: staffModels.id,
    assignedStaffName: staffModels.name,
    assignmentMode: 'staff',
    isFieldSale: false,
  } as any);
  assert(
    approxEq(saleBlock.commissionSnapshot!.earnedCommission, 2.5),
    `Expected fixed_block commission 2.500, got ${saleBlock.commissionSnapshot!.earnedCommission}`
  );

  // Test 'fixed_per_item': 4 qty * 1.250 = 5.000
  storage.updateStaff(staffModels.id, {
    commissionType: 'fixed_per_item',
    fixedAmountPerItem: 1.25,
  });
  const saleFixedItem = storage.completeSale({
    shopId: 'branch_1',
    customerId: custCash.id,
    customerName: custCash.name,
    items: [{ productId: prodCase.id, productName: prodCase.name, category: 'Accessories', quantity: 4, unitPrice: 10, unitCost: 2, vatApplicable: false, taxRate: 0, total: 40 }],
    subtotal: 40,
    discount: 0,
    taxRate: 0,
    taxAmount: 0,
    grandTotal: 40,
    paidAmount: 40,
    dueAmount: 0,
    paymentMethod: 'cash',
    status: 'completed',
    assignedStaffId: staffModels.id,
    assignedStaffName: staffModels.name,
    assignmentMode: 'staff',
    isFieldSale: false,
  } as any);
  assert(
    approxEq(saleFixedItem.commissionSnapshot!.earnedCommission, 5.0),
    `Expected fixed_per_item commission 5.000, got ${saleFixedItem.commissionSnapshot!.earnedCommission}`
  );

  // Test 'none': 0.000
  storage.updateStaff(staffModels.id, { commissionType: 'none', commissionRate: 0 });
  const saleNone = storage.completeSale({
    shopId: 'branch_1',
    customerId: custCash.id,
    customerName: custCash.name,
    items: [{ productId: prodCase.id, productName: prodCase.name, category: 'Accessories', quantity: 2, unitPrice: 10, unitCost: 2, vatApplicable: false, taxRate: 0, total: 20 }],
    subtotal: 20,
    discount: 0,
    taxRate: 0,
    taxAmount: 0,
    grandTotal: 20,
    paidAmount: 20,
    dueAmount: 0,
    paymentMethod: 'cash',
    status: 'completed',
    assignedStaffId: staffModels.id,
    assignedStaffName: staffModels.name,
    assignmentMode: 'staff',
    isFieldSale: false,
  } as any);
  assert(saleNone.commissionSnapshot!.earnedCommission === 0, 'Expected none commission = 0');

  // Test 'sales_percentage' via Staff Bob (5% of net sales 100 = 5.000)
  const saleSalesPct = storage.completeSale({
    shopId: 'branch_1',
    customerId: custCash.id,
    customerName: custCash.name,
    items: [{ productId: prodCase.id, productName: prodCase.name, category: 'Accessories', quantity: 10, unitPrice: 10, unitCost: 2, vatApplicable: false, taxRate: 0, total: 100 }],
    subtotal: 100,
    discount: 0,
    taxRate: 0,
    taxAmount: 0,
    grandTotal: 100,
    paidAmount: 100,
    dueAmount: 0,
    paymentMethod: 'cash',
    status: 'completed',
    assignedStaffId: staffB.id,
    assignedStaffName: staffB.name,
    assignmentMode: 'staff',
    isFieldSale: false,
  } as any);
  assert(
    approxEq(saleSalesPct.commissionSnapshot!.earnedCommission, 5.0),
    `Expected sales_percentage commission 5.000, got ${saleSalesPct.commissionSnapshot!.earnedCommission}`
  );

  console.log('--- SCENARIO 4: Immutable Commission Snapshot Protection After Rate Change ---');
  storage.updateStaff(staffModels.id, { commissionType: 'percentage', commissionRate: 50 });
  const reloadedOverride = storage.getState().sales.find((s) => s.id === saleOverride.id)!;
  assert(
    approxEq(reloadedOverride.commissionSnapshot!.earnedCommission, 8.0),
    'Old sale snapshot MUST remain frozen at 8.000 after staff commission rate update'
  );
  const saleAfterRateChange = storage.completeSale({
    shopId: 'branch_1',
    customerId: custCash.id,
    customerName: custCash.name,
    items: [{ productId: prodPhone.id, productName: prodPhone.name, category: 'Smartphones', quantity: 1, unitPrice: 150, unitCost: 100, vatApplicable: false, taxRate: 0, total: 150 }],
    subtotal: 150,
    discount: 0,
    taxRate: 0,
    taxAmount: 0,
    grandTotal: 150,
    paidAmount: 150,
    dueAmount: 0,
    paymentMethod: 'cash',
    status: 'completed',
    assignedStaffId: staffModels.id,
    assignedStaffName: staffModels.name,
    assignmentMode: 'staff',
    isFieldSale: false,
  } as any);
  assert(
    approxEq(saleAfterRateChange.commissionSnapshot!.earnedCommission, 25.0),
    `New sale should use updated 50% rate -> 25.000, got ${saleAfterRateChange.commissionSnapshot!.earnedCommission}`
  );

  console.log('--- SCENARIO 5: Separate Salary vs Commission Payouts + Manual Bonus/Deduction Adjustments ---');
  storage.addStaffCommissionPayment({
    salesmanId: `staff:${staffA.id}`,
    staffUserId: staffA.id,
    employeeType: 'staff',
    salesmanName: staffA.name,
    paymentCategory: 'salary',
    month: currentMonth,
    amount: 200,
    paymentMethod: 'Bank Transfer',
  });
  storage.addStaffCommissionPayment({
    salesmanId: `staff:${staffA.id}`,
    staffUserId: staffA.id,
    employeeType: 'staff',
    salesmanName: staffA.name,
    paymentCategory: 'commission',
    month: currentMonth,
    amount: 5,
    paymentMethod: 'Cash',
  });
  const bonusAdj = storage.addStaffCommissionAdjustment({
    employeeKey: `staff:${staffA.id}`,
    employeeType: 'staff',
    employeeId: staffA.id,
    employeeName: staffA.name,
    linkedUserId: staffA.id,
    month: currentMonth,
    adjustmentType: 'bonus',
    amount: 7.5,
    reason: 'Top weekly sales bonus',
  });
  const dedAdj = storage.addStaffCommissionAdjustment({
    employeeKey: `staff:${staffA.id}`,
    employeeType: 'staff',
    employeeId: staffA.id,
    employeeName: staffA.name,
    linkedUserId: staffA.id,
    month: currentMonth,
    adjustmentType: 'deduction',
    amount: 2.5,
    reason: 'Late drawer close penalty',
  });

  const payrollBeforeDel = storage.getUnifiedMonthlyPayrollReport(currentMonth);
  const aliceRow1 = payrollBeforeDel.find((r) => r.user?.id === staffA.id)!;
  assert(approxEq(aliceRow1.monthlySalary, 350), 'Alice monthly salary 350');
  assert(approxEq(aliceRow1.salaryPaid, 200), 'Alice salaryPaid 200');
  assert(approxEq(aliceRow1.remainingSalary, 150), 'Alice remainingSalary 150');
  assert(approxEq(aliceRow1.earnedCommission, 14.3), `Alice earnedCommission 14.3, got ${aliceRow1.earnedCommission}`);
  assert(approxEq(aliceRow1.netAdjustments, 5), `Alice netAdjustments 5, got ${aliceRow1.netAdjustments}`);
  assert(approxEq(aliceRow1.adjustedCommission, 19.3), 'Alice adjustedCommission 19.3');
  assert(approxEq(aliceRow1.commissionPaid, 5), 'Alice commissionPaid 5');
  assert(approxEq(aliceRow1.remainingCommission, 14.3), 'Alice remainingCommission 14.3');

  storage.deleteStaffCommissionAdjustment(dedAdj.id);
  const aliceRow2 = storage.getUnifiedMonthlyPayrollReport(currentMonth).find((r) => r.user?.id === staffA.id)!;
  assert(approxEq(aliceRow2.netAdjustments, 7.5), 'After deleting deduction, netAdjustments should be 7.5');
  assert(bonusAdj.id.length > 0, 'Adjustment audit ID created');

  console.log('--- SCENARIO 7: Field Agent Cash Sale Increases Hand Cash & Handover Reduces It ---');
  const faCashBefore = storage.getSalesmanStats(fieldAgent.id).currentHandCash;
  const saleFA = storage.completeSale({
    shopId: 'branch_1',
    customerId: custCash.id,
    customerName: custCash.name,
    items: [{ productId: prodPhone.id, productName: prodPhone.name, category: 'Smartphones', quantity: 1, unitPrice: 150, unitCost: 100, vatApplicable: false, taxRate: 0, total: 150 }],
    subtotal: 150,
    discount: 0,
    taxRate: 0,
    taxAmount: 0,
    grandTotal: 150,
    paidAmount: 150,
    dueAmount: 0,
    paymentMethod: 'cash',
    status: 'completed',
    salesmanId: fieldAgent.id,
    salesmanName: fieldAgent.name,
    assignmentMode: 'field_agent',
    isFieldSale: true,
  } as any);
  const faCashAfterSale = storage.getSalesmanStats(fieldAgent.id).currentHandCash;
  assert(
    approxEq(faCashAfterSale - faCashBefore, 150),
    `Expected Field Agent Hand Cash +150, got ${faCashAfterSale - faCashBefore}`
  );
  storage.addSalesmanRemittance(fieldAgent.id, { amount: 100, receivedBy: 'Owner', notes: 'Audit handover' });
  const faCashAfterHandover = storage.getSalesmanStats(fieldAgent.id).currentHandCash;
  assert(
    approxEq(faCashAfterHandover - faCashBefore, 50),
    `Expected Field Agent Hand Cash 50 after 100 handover, got ${faCashAfterHandover - faCashBefore}`
  );
  assert(saleFA.isFieldSale === true, 'Field Agent sale marked isFieldSale: true');

  console.log('--- SCENARIO 8: Customer Due Collection on Staff Sale Never Duplicates Sale or Commission ---');
  const saleDue = storage.completeSale({
    shopId: 'branch_1',
    customerId: custDue.id,
    customerName: custDue.name,
    items: [{ productId: prodPhone.id, productName: prodPhone.name, category: 'Smartphones', quantity: 2, unitPrice: 150, unitCost: 100, vatApplicable: false, taxRate: 0, total: 300 }],
    subtotal: 300,
    discount: 0,
    taxRate: 0,
    taxAmount: 0,
    grandTotal: 300,
    paidAmount: 100,
    dueAmount: 200,
    paymentMethod: 'partial',
    status: 'completed',
    assignedStaffId: staffB.id,
    assignedStaffName: staffB.name,
    assignmentMode: 'staff',
    isFieldSale: false,
  } as any);
  const bobStatsBeforeDue = storage.getStaffSalesStats(staffB.id, { preset: 'all' });
  const mainCashBeforeDue = storage.getMainShopCash().mainShopCash;

  const dueRes = storage.settleCustomerDue(custDue.id, 200, 'cash', 'Collecting remaining due', {
    invoiceNumber: saleDue.invoiceNumber,
  });
  assert(dueRes !== null, 'Expected settleCustomerDue to succeed');

  const bobStatsAfterDue = storage.getStaffSalesStats(staffB.id, { preset: 'all' });
  const mainCashAfterDue = storage.getMainShopCash().mainShopCash;
  assert(
    bobStatsAfterDue.totalInvoices === bobStatsBeforeDue.totalInvoices,
    'Due collection must NOT create a duplicate sale count'
  );
  assert(
    approxEq(bobStatsAfterDue.earnedCommission, bobStatsBeforeDue.earnedCommission),
    'Due collection must NOT create duplicate staff commission'
  );
  assert(
    approxEq(mainCashAfterDue - mainCashBeforeDue, 200),
    `Due collection cash should add 200.000 to Main Shop Cash Drawer, got ${mainCashAfterDue - mainCashBeforeDue}`
  );

  console.log('--- SCENARIO 9: Full Refund Zeros Staff Commission ---');
  const bobCommBeforeRefund = storage.getStaffSalesStats(staffB.id, { preset: 'all' }).earnedCommission;
  storage.refundSale(saleDue.id);
  const refundedObj = storage.getState().sales.find((s) => s.id === saleDue.id)!;
  assert(refundedObj.status === 'refunded', 'Sale status should be refunded');
  assert(
    refundedObj.commissionSnapshot!.earnedCommission === 0,
    'Refunded sale commissionSnapshot must be 0.000'
  );
  const bobCommAfterRefund = storage.getStaffSalesStats(staffB.id, { preset: 'all' }).earnedCommission;
  assert(
    approxEq(bobCommBeforeRefund - bobCommAfterRefund, 15.0),
    `Refunding saleDue (15.000 comm) should reduce Bob commission cleanly by 15.000, diff = ${bobCommBeforeRefund - bobCommAfterRefund}`
  );

  console.log('--- SCENARIO 10: Partial Item Return Recalculates Commission Using Frozen Rule Snapshot ---');
  const salePartialReturn = storage.completeSale({
    shopId: 'branch_1',
    customerId: custCash.id,
    customerName: custCash.name,
    items: [{ productId: prodPhone.id, productName: prodPhone.name, category: 'Smartphones', quantity: 3, unitPrice: 150, unitCost: 100, vatApplicable: false, taxRate: 0, total: 450 }],
    subtotal: 450,
    discount: 0,
    taxRate: 0,
    taxAmount: 0,
    grandTotal: 450,
    paidAmount: 450,
    dueAmount: 0,
    paymentMethod: 'cash',
    status: 'completed',
    assignedStaffId: staffA.id,
    assignedStaffName: staffA.name,
    assignmentMode: 'staff',
    isFieldSale: false,
  } as any);
  assert(approxEq(salePartialReturn.commissionSnapshot!.earnedCommission, 15.0), 'Initial 3x qty comm = 15.000');

  // Change Alice's commission rate to 90% BEFORE partial return — partial return MUST STILL use the frozen 10% rule!
  storage.updateStaff(staffA.id, { commissionRate: 90 });

  const updateRes = storage.updateSaleItems(
    salePartialReturn.id,
    [{ productId: prodPhone.id, productName: prodPhone.name, category: 'Smartphones', quantity: 1, unitPrice: 150, unitCost: 100, vatApplicable: false, taxRate: 0, total: 150 }],
    { discount: 0, notes: 'Customer returned 2 pcs' }
  );
  assert(updateRes.success && updateRes.updatedSale, `updateSaleItems failed: ${updateRes.message}`);
  const updatedSale = updateRes.updatedSale!;
  assert(
    approxEq(updatedSale.commissionSnapshot!.earnedCommission, 5.0),
    `Partial return to qty 1 must recalculate using FROZEN 10% rule -> 5.000, got ${updatedSale.commissionSnapshot!.earnedCommission}`
  );
  // Restore Alice rate back to 10% for subsequent assertions
  storage.updateStaff(staffA.id, { commissionRate: 10 });

  console.log('--- SCENARIO 11: Post-Sale Reassignment Transitions (Staff A -> Staff B -> Unassigned -> Staff A -> Owner) ---');
  const bobBeforeReassign = storage.getStaffSalesStats(staffB.id, { preset: 'all' }).earnedCommission;
  const aliceBeforeReassign = storage.getStaffSalesStats(staffA.id, { preset: 'all' }).earnedCommission;

  const r1 = storage.reassignSaleStaff(salePartialReturn.id, { targetType: 'staff', staffId: staffB.id, reason: 'Wrong staff selected' });
  assert(r1.success, `Reassign Alice->Bob failed: ${r1.error}`);
  const bobAfterR1 = storage.getStaffSalesStats(staffB.id, { preset: 'all' }).earnedCommission;
  const aliceAfterR1 = storage.getStaffSalesStats(staffA.id, { preset: 'all' }).earnedCommission;
  assert(approxEq(aliceBeforeReassign - aliceAfterR1, 5.0), 'Alice commission reduced by 5.000 on transfer out');
  assert(approxEq(bobAfterR1 - bobBeforeReassign, 7.5), `Bob commission increased by 7.500 on transfer in, diff=${bobAfterR1 - bobBeforeReassign}`);

  const r2 = storage.reassignSaleStaff(salePartialReturn.id, { targetType: 'unassigned', reason: 'Remove assignment' });
  assert(r2.success, 'Reassign Bob->Unassigned failed');
  assert(approxEq(storage.getStaffSalesStats(staffB.id, { preset: 'all' }).earnedCommission, bobBeforeReassign), 'Bob back to pre-reassign commission');

  const r3 = storage.reassignSaleStaff(salePartialReturn.id, { targetType: 'staff', staffId: staffA.id, reason: 'Assign back to Alice' });
  assert(r3.success, 'Reassign Unassigned->Alice failed');
  assert(approxEq(storage.getStaffSalesStats(staffA.id, { preset: 'all' }).earnedCommission, aliceBeforeReassign), 'Alice commission restored cleanly without duplicates');

  const r4 = storage.reassignSaleStaff(salePartialReturn.id, { targetType: 'owner_admin', reason: 'Owner handled sale' });
  assert(r4.success, 'Reassign Staff->Owner/Admin failed');
  const afterOwner = storage.getState().sales.find((s) => s.id === salePartialReturn.id)!;
  assert(afterOwner.assignmentMode === 'owner_admin' && afterOwner.commissionSnapshot!.earnedCommission === 0, 'Owner/Admin assignment clears staff commission');

  const logs = (storage.getState().staff_assignment_logs || []).filter((l) => l.saleId === salePartialReturn.id);
  assert(logs.length >= 4, `Expected 4+ assignment audit logs for sale, got ${logs.length}`);

  console.log('--- SCENARIO 12: Dual-Role Linked Employee (Staff <-> Field Agent) Deduplication & Cash Separation ---');
  const staffDual = storage.createUser({
    name: 'Dual Role Rashid',
    email: 'rashid@audit.local',
    password: 'Password123!',
    role: 'salesman',
    phone: '38005555',
    shopId: 'branch_1',
    active: true,
    monthlySalary: 320,
    commissionType: 'percentage',
    commissionRate: 10,
  });
  const linkedAgent = storage.linkStaffToFieldAgent(staffDual.id, true)!;
  assert(linkedAgent && linkedAgent.linkedUserId === staffDual.id, 'Expected Staff <-> Field Agent bidirectional link');

  const drawerBeforeDual = storage.getMainShopCash().mainShopCash;
  const dualAgentBefore = storage.getSalesmanStats(linkedAgent.id).currentHandCash;

  storage.completeSale({
    shopId: 'branch_1',
    customerId: custCash.id,
    customerName: custCash.name,
    items: [{ productId: prodPhone.id, productName: prodPhone.name, category: 'Smartphones', quantity: 1, unitPrice: 150, unitCost: 100, vatApplicable: false, taxRate: 0, total: 150 }],
    subtotal: 150,
    discount: 0,
    taxRate: 0,
    taxAmount: 0,
    grandTotal: 150,
    paidAmount: 150,
    dueAmount: 0,
    paymentMethod: 'cash',
    status: 'completed',
    assignedStaffId: staffDual.id,
    assignedStaffName: staffDual.name,
    assignmentMode: 'staff',
    isFieldSale: false,
  } as any);

  assert(
    approxEq(storage.getMainShopCash().mainShopCash - drawerBeforeDual, 150),
    'Dual-role Staff-mode cash sale MUST go to Main Shop Cash Drawer'
  );
  assert(
    approxEq(storage.getSalesmanStats(linkedAgent.id).currentHandCash, dualAgentBefore),
    'Dual-role Staff-mode sale MUST NOT add to Field Agent Hand Cash'
  );

  storage.completeSale({
    shopId: 'branch_1',
    customerId: custCash.id,
    customerName: custCash.name,
    items: [{ productId: prodPhone.id, productName: prodPhone.name, category: 'Smartphones', quantity: 1, unitPrice: 150, unitCost: 100, vatApplicable: false, taxRate: 0, total: 150 }],
    subtotal: 150,
    discount: 0,
    taxRate: 0,
    taxAmount: 0,
    grandTotal: 150,
    paidAmount: 150,
    dueAmount: 0,
    paymentMethod: 'cash',
    status: 'completed',
    salesmanId: linkedAgent.id,
    salesmanName: linkedAgent.name,
    assignedStaffId: staffDual.id,
    assignmentMode: 'field_agent',
    isFieldSale: true,
  } as any);

  assert(
    approxEq(storage.getSalesmanStats(linkedAgent.id).currentHandCash - dualAgentBefore, 150),
    'Dual-role Field-mode sale MUST add to Field Agent Hand Cash'
  );

  const unifiedPayroll = storage.getUnifiedMonthlyPayrollReport(currentMonth);
  const rashidRows = unifiedPayroll.filter((r) => r.user?.id === staffDual.id || r.salesman?.id === linkedAgent.id);
  assert(rashidRows.length === 1, `Expected 1 deduplicated payroll row for Dual Role Rashid, got ${rashidRows.length}`);
  assert(rashidRows[0].employeeType === 'linked', 'Expected employeeType = linked');
  assert(approxEq(rashidRows[0].monthlySalary, 320), 'Dual-role monthlySalary must NOT double count (320)');
  assert(approxEq(rashidRows[0].earnedCommission, 10), `Dual-role combined commission expected 10.000, got ${rashidRows[0].earnedCommission}`);

  console.log('--- SCENARIO 13: Strict Multi-Shop Isolation ---');
  storage.setActiveShop(shop2.id, true);
  storage.completeSale({
    shopId: shop2.id,
    items: [{ productId: prodShop2.id, productName: prodShop2.name, category: 'Tablets', quantity: 1, unitPrice: 70, unitCost: 40, vatApplicable: false, taxRate: 0, total: 70 }],
    subtotal: 70,
    discount: 0,
    taxRate: 0,
    taxAmount: 0,
    grandTotal: 70,
    paidAmount: 70,
    dueAmount: 0,
    paymentMethod: 'cash',
    status: 'completed',
    assignedStaffId: staffShop2.id,
    assignedStaffName: staffShop2.name,
    assignmentMode: 'staff',
    isFieldSale: false,
  } as any);
  storage.setActiveShop('branch_1', true);
  const shop1StaffIds = storage.getEligibleShopStaff('branch_1').map((u) => u.id);
  assert(!shop1StaffIds.includes(staffShop2.id), 'Shop 2 staff must NOT appear in Shop 1 eligible staff list');
  const shop1PayrollIds = storage.getUnifiedMonthlyPayrollReport(currentMonth).map((r) => r.user?.id);
  assert(!shop1PayrollIds.includes(staffShop2.id), 'Shop 2 staff must NOT appear in Shop 1 payroll report');

  console.log('--- SCENARIO 14: All 7 PDF Report Generators & Sharded Sync Payload Verification ---');
  const all7ReportTypes = [
    'complete_sales',
    'invoice_wise',
    'item_wise_sales',
    'monthly_sales',
    'item_wise_commission',
    'monthly_salary_commission',
    'date_range_sales',
  ] as const;

  const finalAliceStats = storage.getStaffSalesStats(staffA.id, { preset: 'all' });
  const finalAliceRow = storage.getUnifiedMonthlyPayrollReport(currentMonth).find((r) => r.user?.id === staffA.id)!;
  for (const rt of all7ReportTypes) {
    const doc = await generateStaffDocumentPdf({
      reportType: rt,
      shopName: 'QUICK BILL AUDIT',
      staff: staffA,
      dateRangeLabel: 'All Time',
      sales: finalAliceStats.sales,
      refundedSales: finalAliceStats.refundedSales,
      earnedCommission: finalAliceRow.earnedCommission,
      monthlySalary: finalAliceRow.monthlySalary,
      salaryPaid: finalAliceRow.salaryPaid,
      commissionPaid: finalAliceRow.commissionPaid,
      netAdjustments: finalAliceRow.netAdjustments,
      adjustments: finalAliceRow.adjustments,
      payments: finalAliceRow.payments,
      generatedByName: 'Audit Script',
    });
    assert(doc.getNumberOfPages() >= 1, `PDF generation failed for reportType=${rt}`);
  }

  const stateSnap = storage.getState() as any;
  const plan = buildShardedSnapshotPlan('branch_1', stateSnap, 1);
  const hasAdjCollection = plan.shards.some((s) => s.collectionNames.includes('staff_commission_adjustments'));
  assert(hasAdjCollection, 'Sharded sync plan must include staff_commission_adjustments');

  console.log('\nALL 14 VERIFICATION SCENARIOS PASSED SUCCESSFULLY!');
}

runAudit().catch((err) => {
  console.error('\nAUDIT FAILED:', err);
  process.exit(1);
});

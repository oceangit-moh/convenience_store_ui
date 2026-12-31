import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { App } from './app';
import type { BatchAlert, BillRequest, Product, Sale, SalesAnalytics, StoreUser } from './models/store.models';
import { StoreApiService } from './services/store-api.service';

describe('App', () => {
  const product: Product = {
    id: 1,
    name: 'Coffee',
    barcode: null,
    purchasePrice: null,
    sellingPrice: 2.5,
    brand: null,
    supplier: null,
    expiryDate: null,
    lowStockThreshold: 10,
    active: true,
    taxCategory: 'STANDARD',
    category: 'Uncategorized',
    price: 2.5,
    quantity: 20,
  };
  const receipt: Sale = {
    id: 1,
    billNumber: 'CS-00000001',
    storeName: 'Convenience Store',
    createdAt: '2026-12-30T12:00:00',
    items: [{
      productName: 'Coffee',
      unitPrice: 2.5,
      quantity: 1,
      lineTotal: 2.5,
      taxCategory: 'STANDARD',
      category: 'Uncategorized',
      taxRate: 0.0825,
      discountAmount: 0,
      taxAmount: 0.21,
    }],
    subtotal: 2.5,
    discount: 0,
    tax: 0.21,
    total: 2.71,
    paymentMethod: 'CASH',
  };
  const salesAnalytics: SalesAnalytics = {
    summary: {
      asOfDate: '2026-12-30',
      dailyRevenue: 10,
      monthlyRevenue: 100,
      dailyGrossProfit: 4,
      monthlyGrossProfit: 40,
      totalTransactions: 12,
      averageBillAmount: 8.33,
    },
    topSellingProducts: [{ productId: 1, productName: 'Coffee', unitsSold: 5, netSales: 12.5 }],
    topProfitableProducts: [{ productId: 1, productName: 'Coffee', grossProfit: 7.5 }],
    categorySales: [{ category: 'Uncategorized', unitsSold: 5, netSales: 12.5 }],
  };
  let barcodeLookup: (barcode: string) => ReturnType<StoreApiService['getProductByBarcode']>;
  let apiUser: StoreUser;
  let expiring: BatchAlert[];
  let expired: BatchAlert[];
  let lowStock: Product[];
  const storeApiStub = {
    getProducts: () => of([product]),
    getCurrentUser: () => of(apiUser),
    getLowStockProducts: () => of(lowStock),
    getExpiringBatches: () => of(expiring),
    getExpiredBatches: () => of(expired),
    getSales: () => of([]),
    getSaleReceipt: () => of(receipt),
    getDailyRevenue: () => of(0),
    getSalesAnalytics: () => of(salesAnalytics),
    getSuppliers: () => of([]),
    getPurchaseOrders: () => of([]),
    getEmployees: () => of([]),
    login: () => of(apiUser),
    logout: () => of(void 0),
    createProduct: () => of(product),
    updateProduct: () => of(product),
    deleteProduct: () => of(void 0),
    receiveStock: () => of(product),
    getProductByBarcode: (barcode: string) => barcodeLookup(barcode),
    createBill: (request: BillRequest) => of({
      ...receipt,
      discount: request.discount,
      paymentMethod: request.paymentMethod,
      total: receipt.subtotal - request.discount + receipt.tax,
    }),
  };

  beforeEach(async () => {
    apiUser = { username: 'admin', role: 'ADMIN' };
    expiring = [];
    expired = [];
    lowStock = [];
    barcodeLookup = () => of({ ...product, barcode: '123456' });
    await TestBed.configureTestingModule({
      imports: [App],
      providers: [
        {
          provide: StoreApiService,
          useValue: storeApiStub,
        },
      ],
    })
      .compileComponents();
  });

  it('should render inventory returned by the store API', async () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    const app = fixture.componentInstance;
    app.currentUser.set({ username: 'admin', role: 'ADMIN' });
    app.authInitialized.set(true);
    fixture.detectChanges();
    await app.refreshAll();
    app.addToCart(product);
    fixture.detectChanges();
    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.querySelector('h1')?.textContent).toContain('Good day, Store Manager');
    expect(compiled.querySelector('.product-name')?.textContent).toContain('Coffee');
    expect(compiled.querySelector('.metric-value')?.textContent).toContain('1');
    expect(compiled.querySelector('.cart-count')?.textContent).toContain('1 item');
    expect(compiled.querySelector('.cart-total strong')?.textContent).toBe('$2.50');
    expect(compiled.querySelector('#analytics')?.textContent).toContain('$100.00');
    expect(compiled.querySelector('#analytics')?.textContent).toContain('Top 5 profitable products');
  });

  it('adds every barcode scan and keeps the scan input focused', async () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    const app = fixture.componentInstance;
    app.currentUser.set({ username: 'admin', role: 'ADMIN' });
    app.authInitialized.set(true);
    fixture.detectChanges();
    const input = (fixture.nativeElement as HTMLElement).querySelector('#billing-barcode') as
      | HTMLInputElement
      | null;

    app.barcodeValue = '123456';
    const enter = new KeyboardEvent('keydown', { key: 'Enter', cancelable: true });
    await app.onBarcodeKeydown(enter);
    expect(enter.defaultPrevented).toBe(true);

    app.barcodeValue = '123456';
    await app.scanBarcode();
    fixture.detectChanges();

    expect(app.cart().get(product.id)).toBe(2);
    expect(app.barcodeFeedback()).toContain('Coffee');
    expect(input?.value).toBe('');
    expect(document.activeElement).toBe(input);
  });

  it('shows an error when a barcode is unknown', async () => {
    barcodeLookup = () => throwError(() => new HttpErrorResponse({ status: 404 }));
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    const app = fixture.componentInstance;
    app.currentUser.set({ username: 'admin', role: 'ADMIN' });
    app.authInitialized.set(true);
    fixture.detectChanges();

    app.barcodeValue = 'missing';
    await app.scanBarcode();

    expect(app.barcodeError()).toBe('No product found for barcode "missing".');
    expect(app.cart().size).toBe(0);
  });

  it('does not add more scanned units than are in stock', async () => {
    barcodeLookup = () => of({ ...product, barcode: '123456', quantity: 1 });
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    const app = fixture.componentInstance;
    app.currentUser.set({ username: 'admin', role: 'ADMIN' });
    app.authInitialized.set(true);
    fixture.detectChanges();

    app.barcodeValue = '123456';
    await app.scanBarcode();
    app.barcodeValue = '123456';
    await app.scanBarcode();

    expect(app.cart().get(product.id)).toBe(1);
    expect(app.toasts().some((toast) => toast.type === 'error')).toBe(true);
  });

  it('opens the saved customer receipt after successful checkout', async () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    const app = fixture.componentInstance;
    app.currentUser.set({ username: 'admin', role: 'ADMIN' });
    app.authInitialized.set(true);
    fixture.detectChanges();
    const dialog = (fixture.nativeElement as HTMLElement).querySelector(
      '.receipt-dialog',
    ) as HTMLDialogElement;
    dialog.showModal = () => dialog.setAttribute('open', '');

    await app.refreshAll();
    app.addToCart(product);
    app.discount = 0.5;
    app.paymentMethod = 'CARD';
    await app.checkout();
    fixture.detectChanges();

    expect(app.receipt()?.billNumber).toBe('CS-00000001');
    expect(dialog.hasAttribute('open')).toBe(true);
    expect(fixture.nativeElement.querySelector('.receipt-heading h2')?.textContent).toContain(
      'Convenience Store',
    );
    expect(fixture.nativeElement.querySelector('.receipt-payment')?.textContent).toContain('CARD');
  });

  it('shows dashboard expiry indicators and batch alerts to administrators', async () => {
    expiring = [{
      batchId: 7,
      productId: product.id,
      productName: product.name,
      quantity: 3,
      expiryDate: '2026-12-31',
      daysUntilExpiry: 1,
    }];
    expired = [{
      batchId: 8,
      productId: product.id,
      productName: product.name,
      quantity: 2,
      expiryDate: '2026-12-29',
      daysUntilExpiry: -1,
    }];
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    await fixture.whenStable();
    const app = fixture.componentInstance;
    app.currentUser.set(apiUser);
    app.authInitialized.set(true);
    await app.refreshAll();
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('.alert-metric-grid')?.textContent).toContain('Expiring in 7 days');
    expect(fixture.nativeElement.querySelector('.alert-metric-grid')?.textContent).toContain('Expired batches');
    expect(fixture.nativeElement.querySelector('.expiry-danger')?.textContent).toContain('excluded from sales');
  });

  it('hides administration and reporting panels from cashiers while keeping billing available', async () => {
    apiUser = { username: 'cashier', role: 'CASHIER' };
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    await fixture.whenStable();
    const app = fixture.componentInstance;
    app.currentUser.set(apiUser);
    app.authInitialized.set(true);
    await app.refreshAll();
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('#billing')).not.toBeNull();
    expect(fixture.nativeElement.querySelector('#inventory')).not.toBeNull();
    expect(fixture.nativeElement.querySelector('#analytics')).toBeNull();
    expect(fixture.nativeElement.querySelector('#employees')).toBeNull();
    expect(fixture.nativeElement.querySelector('.mini-button.add-to-cart')).not.toBeNull();
    expect(fixture.nativeElement.querySelector('.mini-button.delete-button')).toBeNull();
  });

  it('renders expiry counts and low-stock notifications from alert APIs', async () => {
    expiring = [{
      batchId: 7,
      productId: product.id,
      productName: product.name,
      quantity: 3,
      expiryDate: '2026-12-31',
      daysUntilExpiry: 1,
    }];
    lowStock = [{ ...product, quantity: 2 }];
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    await fixture.whenStable();
    const app = fixture.componentInstance;
    app.currentUser.set(apiUser);
    app.authInitialized.set(true);
    await app.refreshAll();
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('.alert-metric-grid')?.textContent).toContain('Expiring in 7 days');
    expect(fixture.nativeElement.querySelector('.alerts-panel')?.textContent).toContain('Low-stock alerts');
    expect(fixture.nativeElement.querySelector('.alert-item-name')?.textContent).toContain('Coffee');
  });

  it('allows cashiers to view a saved receipt', async () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    await fixture.whenStable();
    const app = fixture.componentInstance;
    app.currentUser.set({ username: 'cashier', role: 'CASHIER' });
    app.authInitialized.set(true);
    app.receiptLookupId = '1';
    fixture.detectChanges();
    const dialog = (fixture.nativeElement as HTMLElement).querySelector(
      '.receipt-dialog',
    ) as HTMLDialogElement;
    dialog.showModal = () => dialog.setAttribute('open', '');

    await app.lookupReceipt();
    fixture.detectChanges();

    expect(app.receipt()?.billNumber).toBe('CS-00000001');
    expect(dialog.hasAttribute('open')).toBe(true);
  });
});

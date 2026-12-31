import { HttpErrorResponse } from '@angular/common/http';
import {
  AfterViewInit,
  Component,
  computed,
  ElementRef,
  OnInit,
  signal,
  ViewChild,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import type { Chart as ChartInstance } from 'chart.js';
import { firstValueFrom } from 'rxjs';
import type {
  BatchAlert,
  CartLine,
  Employee,
  PaymentMethod,
  Product,
  ProductRequest,
  PurchaseOrder,
  PurchaseOrderRequest,
  Sale,
  SalesAnalytics,
  StoreUser,
  Supplier,
  SupplierRequest,
  StockReceiptRequest,
  Toast,
} from './models/store.models';
import { StoreApiService } from './services/store-api.service';

@Component({
  imports: [FormsModule],
  selector: 'app-root',
  templateUrl: './app.html',
})
export class App implements OnInit, AfterViewInit {
  private static readonly LOW_STOCK_THRESHOLD = 10;
  private readonly currency = new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
  });
  private nextToastId = 0;
  private chartsInitialized = false;
  private topSellingChart?: ChartInstance;
  private topProfitableChart?: ChartInstance;
  private categorySalesChart?: ChartInstance;
  private chartRenderRequest = 0;

  @ViewChild('productDialog') private productDialog?: ElementRef<HTMLDialogElement>;
  @ViewChild('productNameInput') private productNameInput?: ElementRef<HTMLInputElement>;
  @ViewChild('stockDialog') private stockDialog?: ElementRef<HTMLDialogElement>;
  @ViewChild('purchaseOrderDialog') private purchaseOrderDialog?: ElementRef<HTMLDialogElement>;
  @ViewChild('barcodeInput') private barcodeInput?: ElementRef<HTMLInputElement>;
  @ViewChild('receiptDialog') private receiptDialog?: ElementRef<HTMLDialogElement>;
  @ViewChild('topSellingChart') private topSellingCanvas?: ElementRef<HTMLCanvasElement>;
  @ViewChild('topProfitableChart') private topProfitableCanvas?: ElementRef<HTMLCanvasElement>;
  @ViewChild('categorySalesChart') private categorySalesCanvas?: ElementRef<HTMLCanvasElement>;

  readonly products = signal<Product[]>([]);
  readonly lowStockProducts = signal<Product[]>([]);
  readonly expiringBatches = signal<BatchAlert[]>([]);
  readonly expiredBatches = signal<BatchAlert[]>([]);
  readonly suppliers = signal<Supplier[]>([]);
  readonly supplierHistory = signal<PurchaseOrder[]>([]);
  readonly supplierHistoryName = signal('');
  readonly purchaseOrders = signal<PurchaseOrder[]>([]);
  readonly employees = signal<Employee[]>([]);
  readonly currentUser = signal<StoreUser | null>(null);
  readonly authInitialized = signal(false);
  readonly isAdmin = computed(() => this.currentUser()?.role === 'ADMIN');
  readonly sales = signal<Sale[]>([]);
  readonly dailyRevenue = signal(0);
  readonly cart = signal(new Map<number, number>());
  readonly search = signal('');
  readonly apiStatus = signal<'connecting' | 'connected' | 'disconnected'>('connecting');
  readonly formError = signal('');
  readonly barcodeError = signal('');
  readonly barcodeFeedback = signal('');
  readonly receipt = signal<Sale | null>(null);
  readonly salesAnalytics = signal<SalesAnalytics | null>(null);
  readonly isSavingProduct = signal(false);
  readonly isReceivingStock = signal(false);
  readonly isCheckingOut = signal(false);
  readonly isLoggingIn = signal(false);
  readonly toasts = signal<Toast[]>([]);
  readonly filteredProducts = computed(() => {
    const query = this.search().trim().toLocaleLowerCase();
    return this.products().filter((product) => product.name.toLocaleLowerCase().includes(query));
  });

  readonly cartLines = computed<CartLine[]>(() => {
    const productsById = new Map(this.products().map((product) => [product.id, product]));
    return [...this.cart()].flatMap(([id, quantity]) => {
      const product = productsById.get(id);
      return product ? [{ product, quantity }] : [];
    });
  });

  readonly cartItemCount = computed(() =>
    this.cartLines().reduce((count, line) => count + line.quantity, 0),
  );
  readonly cartSubtotal = computed(() =>
    this.cartLines().reduce((subtotal, line) => subtotal + line.product.sellingPrice * line.quantity, 0),
  );
  readonly sortedSales = computed(() =>
    [...this.sales()].sort(
      (left, right) => new Date(right.createdAt).getTime() - new Date(left.createdAt).getTime(),
    ),
  );

  readonly todayLabel = new Intl.DateTimeFormat('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(new Date());

  form = {
    name: '',
    barcode: '',
    purchasePrice: '',
    sellingPrice: '',
    brand: '',
    supplier: '',
    expiryDate: '',
    lowStockThreshold: String(App.LOW_STOCK_THRESHOLD),
    active: true,
    taxCategory: 'STANDARD',
    category: 'Uncategorized',
    quantity: '',
  };
  stockForm = { quantity: '', expiryDate: '', purchasePrice: '' };
  barcodeValue = '';
  receiptLookupId = '';
  discount = 0;
  paymentMethod: PaymentMethod = 'CASH';
  receivingProduct: Product | null = null;
  receivingPurchaseOrder: PurchaseOrder | null = null;
  loginError = signal('');
  loginForm = { username: '', password: '' };
  supplierForm = { name: '', contactName: '', email: '', phone: '', address: '' };
  supplierEditingId: number | null = null;
  purchaseOrderSupplierId = '';
  purchaseOrderItemForm = { productId: '', quantity: '1', unitCost: '' };
  purchaseOrderDraftItems = signal<PurchaseOrderRequest['items']>([]);
  receiptLineForms = signal<Record<number, { quantity: string; expiryDate: string }>>({});
  employeeForm = { username: '', password: '', role: 'CASHIER' as StoreUser['role'] };
  editingId: number | null = null;

  constructor(private readonly storeApi: StoreApiService) {}

  ngOnInit(): void {
    void this.restoreSession();
  }

  private async restoreSession(): Promise<void> {
    let user: StoreUser;
    try {
      user = await firstValueFrom(this.storeApi.getCurrentUser());
    } catch (error: unknown) {
      if (!(error instanceof HttpErrorResponse && error.status === 401)) {
        this.showToast(this.errorMessage(error), 'error');
      }
      this.currentUser.set(null);
      this.authInitialized.set(true);
      return;
    }

    this.currentUser.set(user);
    this.authInitialized.set(true);
    try {
      await this.refreshAll();
      this.barcodeInput?.nativeElement.focus();
    } catch (error: unknown) {
      if (error instanceof HttpErrorResponse && error.status === 401) {
        this.currentUser.set(null);
        this.cart.set(new Map());
      } else {
        this.showToast(this.errorMessage(error), 'error');
      }
    }
  }

  ngAfterViewInit(): void {
    this.barcodeInput?.nativeElement.focus();
    this.chartsInitialized = true;
    void this.renderAnalyticsCharts().catch((error: unknown) =>
      this.showToast(`Could not render analytics charts: ${this.errorMessage(error)}`, 'error'));
  }

  money(value: number): string {
    return this.currency.format(Number(value) || 0);
  }

  dateTime(value: string): string {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? '—' : date.toLocaleString();
  }

  percent(rate: number | null): string {
    return `${((rate ?? 0) * 100).toFixed(2)}%`;
  }

  productInitial(name: string): string {
    return name.trim().charAt(0).toLocaleUpperCase() || '?';
  }

  productName(productId: number): string {
    return this.products().find((product) => product.id === productId)?.name ?? `Product ${productId}`;
  }

  changeEmployeeEnabled(employee: Employee, event: Event): void {
    this.updateEmployee(employee, { enabled: (event.target as HTMLInputElement).checked });
  }

  saleItemsText(sale: Sale): string {
    return sale.items.map((item) => `${item.productName} × ${item.quantity}`).join(', ');
  }

  setSearch(event: Event): void {
    this.search.set((event.target as HTMLInputElement).value);
  }

  async refreshAll(): Promise<void> {
    const [products] = await Promise.allSettled([firstValueFrom(this.storeApi.getProducts())]);
    const failures: string[] = [];

    if (products.status === 'fulfilled') this.products.set(products.value);
    else failures.push(`products: ${this.errorMessage(products.reason)}`);

    if (!this.isAdmin()) {
      this.apiStatus.set(failures.length ? 'disconnected' : 'connected');
      if (failures.length) throw new Error(failures.join(' '));
      return;
    }

    const [lowStock, expiring, expired, sales, revenue, analytics, suppliers, purchaseOrders, employees] =
      await Promise.allSettled([
        firstValueFrom(this.storeApi.getLowStockProducts()),
        firstValueFrom(this.storeApi.getExpiringBatches()),
        firstValueFrom(this.storeApi.getExpiredBatches()),
        firstValueFrom(this.storeApi.getSales()),
        firstValueFrom(this.storeApi.getDailyRevenue(this.localDateString())),
        firstValueFrom(this.storeApi.getSalesAnalytics()),
        firstValueFrom(this.storeApi.getSuppliers()),
        firstValueFrom(this.storeApi.getPurchaseOrders()),
        firstValueFrom(this.storeApi.getEmployees()),
      ]);
    if (lowStock.status === 'fulfilled') this.lowStockProducts.set(lowStock.value);
    else failures.push(`low-stock alerts: ${this.errorMessage(lowStock.reason)}`);

    if (expiring.status === 'fulfilled') this.expiringBatches.set(expiring.value);
    else failures.push(`expiring inventory alerts: ${this.errorMessage(expiring.reason)}`);
    if (expired.status === 'fulfilled') this.expiredBatches.set(expired.value);
    else failures.push(`expired inventory alerts: ${this.errorMessage(expired.reason)}`);
    if (sales.status === 'fulfilled') this.sales.set(sales.value);
    else failures.push(`sales history: ${this.errorMessage(sales.reason)}`);

    if (revenue.status === 'fulfilled') this.dailyRevenue.set(revenue.value);
    else failures.push(`today's revenue: ${this.errorMessage(revenue.reason)}`);

    if (analytics.status === 'fulfilled') {
      this.salesAnalytics.set(analytics.value);
      void this.renderAnalyticsCharts().catch((error: unknown) =>
        this.showToast(`Could not render analytics charts: ${this.errorMessage(error)}`, 'error'));
    } else failures.push(`sales analytics: ${this.errorMessage(analytics.reason)}`);

    if (suppliers.status === 'fulfilled') this.suppliers.set(suppliers.value);
    else failures.push(`suppliers: ${this.errorMessage(suppliers.reason)}`);
    if (purchaseOrders.status === 'fulfilled') this.purchaseOrders.set(purchaseOrders.value);
    else failures.push(`purchase orders: ${this.errorMessage(purchaseOrders.reason)}`);
    if (employees.status === 'fulfilled') this.employees.set(employees.value);
    else failures.push(`employees: ${this.errorMessage(employees.reason)}`);

    this.syncCartWithProducts();
    this.apiStatus.set(failures.length ? 'disconnected' : 'connected');
    if (failures.length) throw new Error(failures.join(' '));
  }

  async login(): Promise<void> {
    this.loginError.set('');
    this.isLoggingIn.set(true);
    try {
      const user = await firstValueFrom(
        this.storeApi.login(this.loginForm.username.trim(), this.loginForm.password),
      );
      this.currentUser.set(user);
      this.authInitialized.set(true);
      this.loginForm.password = '';
      try {
        await this.refreshAll();
        this.barcodeInput?.nativeElement.focus();
      } catch (error: unknown) {
        this.showToast(this.errorMessage(error), 'error');
      }
    } catch (error: unknown) {
      this.loginError.set(this.errorMessage(error));
    } finally {
      this.isLoggingIn.set(false);
    }
  }

  async logout(): Promise<void> {
    try {
      await firstValueFrom(this.storeApi.logout());
      this.currentUser.set(null);
      this.products.set([]);
      this.lowStockProducts.set([]);
      this.expiringBatches.set([]);
      this.expiredBatches.set([]);
      this.sales.set([]);
      this.salesAnalytics.set(null);
      this.destroyAnalyticsCharts();
      this.suppliers.set([]);
      this.purchaseOrders.set([]);
      this.employees.set([]);
      this.supplierHistory.set([]);
      this.cart.set(new Map());
    } catch (error: unknown) {
      if (error instanceof HttpErrorResponse && error.status === 401) {
        this.currentUser.set(null);
        this.cart.set(new Map());
      } else {
        this.showToast(this.errorMessage(error), 'error');
      }
    }
  }

  editSupplier(supplier: Supplier): void {
    this.supplierEditingId = supplier.id;
    this.supplierForm = {
      name: supplier.name,
      contactName: supplier.contactName ?? '',
      email: supplier.email ?? '',
      phone: supplier.phone ?? '',
      address: supplier.address ?? '',
    };
  }

  async saveSupplier(): Promise<void> {
    const request: SupplierRequest = { ...this.supplierForm, name: this.supplierForm.name.trim() };
    try {
      if (this.supplierEditingId === null) {
        await firstValueFrom(this.storeApi.createSupplier(request));
      } else {
        await firstValueFrom(this.storeApi.updateSupplier(this.supplierEditingId, request));
      }
      this.supplierForm = { name: '', contactName: '', email: '', phone: '', address: '' };
      this.supplierEditingId = null;
      await this.refreshAfterAction('Supplier saved');
    } catch (error: unknown) {
      this.showToast(this.errorMessage(error), 'error');
    }
  }

  async viewSupplierHistory(supplier: Supplier): Promise<void> {
    try {
      this.supplierHistory.set(await firstValueFrom(
        this.storeApi.getSupplierPurchaseOrders(supplier.id),
      ));
      this.supplierHistoryName.set(supplier.name);
    } catch (error: unknown) {
      this.showToast(this.errorMessage(error), 'error');
    }
  }

  addPurchaseOrderItem(): void {
    const productId = Number(this.purchaseOrderItemForm.productId);
    const quantity = Number(this.purchaseOrderItemForm.quantity);
    const unitCost = Number(this.purchaseOrderItemForm.unitCost);
    if (!productId || !Number.isInteger(quantity) || quantity < 1 || !Number.isFinite(unitCost) || unitCost < 0) {
      this.showToast('Choose a product, positive quantity, and valid purchase cost.', 'error');
      return;
    }
    if (this.purchaseOrderDraftItems().some((item) => item.productId === productId)) {
      this.showToast('Each product can only be listed once on an order.', 'error');
      return;
    }
    this.purchaseOrderDraftItems.update((items) => [...items, { productId, quantity, unitCost }]);
  }

  removePurchaseOrderItem(productId: number): void {
    this.purchaseOrderDraftItems.update((items) => items.filter((item) => item.productId !== productId));
  }

  async createPurchaseOrder(): Promise<void> {
    const supplierId = Number(this.purchaseOrderSupplierId);
    const items = this.purchaseOrderDraftItems();
    if (!supplierId || items.length === 0) {
      this.showToast('Select a supplier and add at least one product.', 'error');
      return;
    }
    try {
      await firstValueFrom(this.storeApi.createPurchaseOrder({ supplierId, items }));
      this.purchaseOrderDraftItems.set([]);
      this.purchaseOrderSupplierId = '';
      await this.refreshAfterAction('Purchase order created');
    } catch (error: unknown) {
      this.showToast(this.errorMessage(error), 'error');
    }
  }

  openPurchaseOrderReceipt(order: PurchaseOrder): void {
    if (order.status === 'RECEIVED') return;
    this.receivingPurchaseOrder = order;
    this.receiptLineForms.set(Object.fromEntries(
      order.items.map((item) => [item.id, { quantity: '', expiryDate: '' }]),
    ));
    this.purchaseOrderDialog?.nativeElement.showModal();
  }

  closePurchaseOrderReceipt(): void {
    this.purchaseOrderDialog?.nativeElement.close();
    this.receivingPurchaseOrder = null;
  }

  updateReceiptLine(
    itemId: number,
    field: 'quantity' | 'expiryDate',
    value: string,
  ): void {
    this.receiptLineForms.update((forms) => ({
      ...forms,
      [itemId]: { ...forms[itemId], [field]: value },
    }));
  }

  async receivePurchaseOrder(): Promise<void> {
    const order = this.receivingPurchaseOrder;
    if (!order) return;
    const items = order.items.flatMap((item) => {
      const form = this.receiptLineForms()[item.id];
      const quantity = Number(form?.quantity ?? 0);
      return Number.isInteger(quantity) && quantity > 0
        ? [{ purchaseOrderItemId: item.id, quantity, expiryDate: form.expiryDate || null }]
        : [];
    });
    if (items.length === 0) {
      this.showToast('Enter at least one quantity to receive.', 'error');
      return;
    }
    try {
      await firstValueFrom(this.storeApi.receivePurchaseOrder(order.id, { items }));
      this.closePurchaseOrderReceipt();
      await this.refreshAfterAction('Purchase order receipt saved');
    } catch (error: unknown) {
      this.showToast(this.errorMessage(error), 'error');
    }
  }

  async createEmployee(): Promise<void> {
    try {
      await firstValueFrom(this.storeApi.createEmployee(this.employeeForm));
      this.employeeForm = { username: '', password: '', role: 'CASHIER' };
      await this.refreshAfterAction('Employee created');
    } catch (error: unknown) {
      this.showToast(this.errorMessage(error), 'error');
    }
  }

  async updateEmployee(employee: Employee, changes: { role?: StoreUser['role']; enabled?: boolean }): Promise<void> {
    try {
      await firstValueFrom(this.storeApi.updateEmployee(employee.id, {
        role: changes.role ?? employee.role,
        enabled: changes.enabled ?? employee.enabled,
      }));
      await this.refreshAfterAction('Employee updated');
    } catch (error: unknown) {
      this.showToast(this.errorMessage(error), 'error');
    }
  }

  openProductDialog(product?: Product): void {
    this.editingId = product?.id ?? null;
    this.form = product
      ? {
          name: product.name,
          barcode: product.barcode ?? '',
          purchasePrice: product.purchasePrice === null ? '' : String(product.purchasePrice),
          sellingPrice: String(product.sellingPrice),
          brand: product.brand ?? '',
          supplier: product.supplier ?? '',
          expiryDate: product.expiryDate ?? '',
          lowStockThreshold: String(product.lowStockThreshold),
          active: product.active,
          taxCategory: product.taxCategory,
          category: product.category,
          quantity: String(product.quantity),
        }
      : {
          name: '',
          barcode: '',
          purchasePrice: '',
          sellingPrice: '',
          brand: '',
          supplier: '',
          expiryDate: '',
          lowStockThreshold: String(App.LOW_STOCK_THRESHOLD),
          active: true,
          taxCategory: 'STANDARD',
          category: 'Uncategorized',
          quantity: '',
        };
    this.formError.set('');
    this.productDialog?.nativeElement.showModal();
    this.productNameInput?.nativeElement.focus();
  }

  closeProductDialog(): void {
    this.productDialog?.nativeElement.close();
  }

  openStockDialog(product: Product): void {
    this.receivingProduct = product;
    this.stockForm = { quantity: '', expiryDate: '', purchasePrice: '' };
    this.formError.set('');
    this.stockDialog?.nativeElement.showModal();
  }

  closeStockDialog(): void {
    this.stockDialog?.nativeElement.close();
  }

  closeStockDialogOnBackdrop(event: MouseEvent): void {
    if (event.target === this.stockDialog?.nativeElement) this.closeStockDialog();
  }

  async receiveStock(): Promise<void> {
    if (!this.receivingProduct) return;
    const request: StockReceiptRequest = {
      quantity: Number(this.stockForm.quantity),
      expiryDate: this.stockForm.expiryDate || null,
      purchasePrice: this.stockForm.purchasePrice === '' ? null : Number(this.stockForm.purchasePrice),
    };
    this.isReceivingStock.set(true);
    this.formError.set('');

    try {
      await firstValueFrom(this.storeApi.receiveStock(this.receivingProduct.id, request));
      this.closeStockDialog();
      this.showToast(`${request.quantity} unit(s) received for ${this.receivingProduct.name}.`);
    } catch (error: unknown) {
      this.formError.set(this.errorMessage(error));
      return;
    } finally {
      this.isReceivingStock.set(false);
    }

    await this.refreshAfterAction('Stock received');
  }

  closeDialogOnBackdrop(event: MouseEvent): void {
    if (event.target === this.productDialog?.nativeElement) this.closeProductDialog();
  }

  async saveProduct(): Promise<void> {
    const request: ProductRequest = {
      name: this.form.name.trim(),
      barcode: this.form.barcode.trim(),
      purchasePrice: this.form.purchasePrice === '' ? null : Number(this.form.purchasePrice),
      sellingPrice: Number(this.form.sellingPrice),
      brand: this.form.brand.trim(),
      supplier: this.form.supplier.trim(),
      expiryDate: this.form.expiryDate || null,
      lowStockThreshold: Number(this.form.lowStockThreshold),
      active: this.form.active,
      taxCategory: this.form.taxCategory.trim().toUpperCase(),
      category: this.form.category.trim() || 'Uncategorized',
      clearPurchasePrice: this.form.purchasePrice === '',
      clearExpiryDate: this.form.expiryDate === '',
      price: Number(this.form.sellingPrice),
      quantity: Number(this.form.quantity),
    };
    const editingId = this.editingId;
    this.isSavingProduct.set(true);
    this.formError.set('');

    try {
      if (editingId === null) {
        await firstValueFrom(this.storeApi.createProduct(request));
      } else {
        await firstValueFrom(this.storeApi.updateProduct(editingId, request));
      }
      this.closeProductDialog();
      this.showToast(editingId === null ? 'Product added.' : 'Product updated.');
    } catch (error: unknown) {
      this.formError.set(this.errorMessage(error));
      return;
    } finally {
      this.isSavingProduct.set(false);
    }

    await this.refreshAfterAction('Product saved');
  }

  async deleteProduct(product: Product): Promise<void> {
    if (!window.confirm(`Delete "${product.name}" from inventory?`)) return;

    try {
      await firstValueFrom(this.storeApi.deleteProduct(product.id));
      this.cart.update((current) => {
        const next = new Map(current);
        next.delete(product.id);
        return next;
      });
      this.showToast(`${product.name} was deleted.`);
    } catch (error: unknown) {
      this.showToast(this.errorMessage(error), 'error');
      return;
    }

    await this.refreshAfterAction('Product deleted');
  }

  onBarcodeKeydown(event: KeyboardEvent): Promise<void> | void {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    return this.scanBarcode();
  }

  async scanBarcode(): Promise<void> {
    const barcode = this.barcodeValue.trim();
    if (!barcode) return;

    this.barcodeValue = '';
    this.barcodeError.set('');
    this.barcodeFeedback.set('');
    try {
      const product = await firstValueFrom(this.storeApi.getProductByBarcode(barcode));
      this.products.update((current) => {
        const found = current.some((item) => item.id === product.id);
        return found
          ? current.map((item) => (item.id === product.id ? product : item))
          : [...current, product];
      });
      if (this.addToCart(product)) {
        const quantity = this.cart().get(product.id) ?? 0;
        this.barcodeFeedback.set(`Added ${product.name} to cart (${quantity}).`);
      }
    } catch (error: unknown) {
      this.barcodeError.set(
        error instanceof HttpErrorResponse && error.status === 404
          ? `No product found for barcode "${barcode}".`
          : this.errorMessage(error),
      );
    } finally {
      this.barcodeInput?.nativeElement.focus();
    }
  }

  addToCart(product: Product): boolean {
    if (!product.active) {
      this.showToast('This product is inactive and cannot be sold.', 'error');
      return false;
    }
    if (product.quantity < 1) {
      this.showToast('This product is currently out of stock.', 'error');
      return false;
    }

    const currentQuantity = this.cart().get(product.id) ?? 0;
    if (currentQuantity >= product.quantity) {
      this.showToast(`Only ${product.quantity} unit(s) of ${product.name} are in stock.`, 'error');
      return false;
    }

    this.cart.update((current) => {
      const next = new Map(current);
      next.set(product.id, currentQuantity + 1);
      return next;
    });
    return true;
  }

  changeCartQuantity(product: Product, change: -1 | 1): void {
    const currentQuantity = this.cart().get(product.id) ?? 0;
    if (change === 1) {
      this.addToCart(product);
      return;
    }

    this.cart.update((current) => {
      const next = new Map(current);
      if (currentQuantity <= 1) next.delete(product.id);
      else next.set(product.id, currentQuantity - 1);
      return next;
    });
  }

  async checkout(): Promise<void> {
    const items = [...this.cart()].map(([productId, quantity]) => ({ productId, quantity }));
    if (!items.length) return;
    if (this.discount < 0 || this.discount > this.cartSubtotal()) {
      this.showToast('Discount must be between zero and the subtotal.', 'error');
      return;
    }

    this.isCheckingOut.set(true);
    try {
      const savedReceipt = await firstValueFrom(this.storeApi.createBill({
        items,
        discount: this.discount,
        paymentMethod: this.paymentMethod,
      }));
      this.receipt.set(savedReceipt);
      this.cart.set(new Map());
      this.discount = 0;
      this.paymentMethod = 'CASH';
      this.showToast('Checkout complete. The sale has been recorded.');
      this.receiptDialog?.nativeElement.showModal();
    } catch (error: unknown) {
      this.showToast(this.errorMessage(error), 'error');
      return;
    } finally {
      this.isCheckingOut.set(false);
    }

    await this.refreshAfterAction('Checkout completed');
  }

  closeReceipt(): void {
    this.receiptDialog?.nativeElement.close();
  }

  async lookupReceipt(): Promise<void> {
    const saleId = Number(this.receiptLookupId);
    if (!Number.isInteger(saleId) || saleId < 1) {
      this.showToast('Enter a valid receipt number.', 'error');
      return;
    }
    try {
      this.receipt.set(await firstValueFrom(this.storeApi.getSaleReceipt(saleId)));
      this.receiptDialog?.nativeElement.showModal();
    } catch (error: unknown) {
      this.showToast(this.errorMessage(error), 'error');
    }
  }

  printReceipt(): void {
    window.print();
  }

  private async renderAnalyticsCharts(): Promise<void> {
    const analytics = this.salesAnalytics();
    const requestId = ++this.chartRenderRequest;
    if (
      !this.chartsInitialized ||
      !analytics ||
      typeof CanvasRenderingContext2D === 'undefined' ||
      !this.topSellingCanvas ||
      !this.topProfitableCanvas ||
      !this.categorySalesCanvas
    ) {
      return;
    }

    const { default: Chart } = await import('chart.js/auto');
    if (requestId !== this.chartRenderRequest || !this.topSellingCanvas
      || !this.topProfitableCanvas || !this.categorySalesCanvas) return;
    this.destroyAnalyticsCharts();

    this.topSellingChart = new Chart(this.topSellingCanvas.nativeElement, {
      type: 'bar',
      data: {
        labels: analytics.topSellingProducts.map((item) => item.productName),
        datasets: [{
          label: 'Units sold',
          data: analytics.topSellingProducts.map((item) => item.unitsSold),
          backgroundColor: '#67a47f',
          borderRadius: 5,
        }],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { display: false } },
        scales: { y: { beginAtZero: true, ticks: { precision: 0 } } },
      },
    });

    this.topProfitableChart = new Chart(this.topProfitableCanvas.nativeElement, {
      type: 'bar',
      data: {
        labels: analytics.topProfitableProducts.map((item) => item.productName),
        datasets: [{
          label: 'Gross profit',
          data: analytics.topProfitableProducts.map((item) => item.grossProfit),
          backgroundColor: '#8b83c6',
          borderRadius: 5,
        }],
      },
      options: {
        indexAxis: 'y',
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { display: false } },
        scales: { x: { beginAtZero: true } },
      },
    });

    this.categorySalesChart = new Chart(this.categorySalesCanvas.nativeElement, {
      type: 'doughnut',
      data: {
        labels: analytics.categorySales.map((item) => item.category),
        datasets: [{
          data: analytics.categorySales.map((item) => item.netSales),
          backgroundColor: ['#67a47f', '#e3b15b', '#8b83c6', '#6fa6b6', '#dc8f7a', '#a8b2a9'],
          borderWidth: 0,
        }],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { position: 'bottom' } },
      },
    });
  }

  private destroyAnalyticsCharts(): void {
    this.topSellingChart?.destroy();
    this.topProfitableChart?.destroy();
    this.categorySalesChart?.destroy();
    this.topSellingChart = undefined;
    this.topProfitableChart = undefined;
    this.categorySalesChart = undefined;
  }

  dismissToast(id: number): void {
    this.toasts.update((current) => current.filter((toast) => toast.id !== id));
  }

  private async refreshAfterAction(action: string): Promise<void> {
    try {
      await this.refreshAll();
    } catch (error: unknown) {
      this.showToast(`${action}, but some dashboard data could not refresh: ${this.errorMessage(error)}`, 'error');
    }
  }

  private syncCartWithProducts(): void {
    const productsById = new Map(this.products().map((product) => [product.id, product]));
    this.cart.update((current) => {
      const next = new Map<number, number>();
      for (const [id, quantity] of current) {
        const product = productsById.get(id);
        if (product && product.active && product.quantity > 0) {
          next.set(id, Math.min(quantity, product.quantity));
        }
      }
      return next;
    });
  }

  private localDateString(date = new Date()): string {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }

  private errorMessage(error: unknown): string {
    if (error instanceof HttpErrorResponse) {
      const body: unknown = error.error;
      if (typeof body === 'object' && body !== null) {
        for (const key of ['message', 'error', 'detail']) {
          const message = Reflect.get(body, key);
          if (typeof message === 'string' && message) return message;
        }
      }
      if (typeof body === 'string' && body) return body;
      return error.message || `Request failed (${error.status}).`;
    }
    return error instanceof Error ? error.message : 'An unexpected error occurred.';
  }

  private showToast(message: string, type: Toast['type'] = 'success'): void {
    const id = this.nextToastId++;
    this.toasts.update((current) => [...current, { id, message, type }]);
    window.setTimeout(() => this.dismissToast(id), 4200);
  }
}

import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, ElementRef, OnInit, signal, ViewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import type {
  CartLine,
  Product,
  ProductRequest,
  Sale,
  StockReceiptRequest,
  Toast,
} from './models/store.models';
import { StoreApiService } from './services/store-api.service';

@Component({
  imports: [FormsModule],
  selector: 'app-root',
  templateUrl: './app.html',
})
export class App implements OnInit {
  private static readonly LOW_STOCK_THRESHOLD = 10;
  private static readonly TAX_RATE = 0.0825;
  private readonly currency = new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
  });
  private nextToastId = 0;

  @ViewChild('productDialog') private productDialog?: ElementRef<HTMLDialogElement>;
  @ViewChild('productNameInput') private productNameInput?: ElementRef<HTMLInputElement>;
  @ViewChild('stockDialog') private stockDialog?: ElementRef<HTMLDialogElement>;

  readonly products = signal<Product[]>([]);
  readonly lowStockProducts = signal<Product[]>([]);
  readonly sales = signal<Sale[]>([]);
  readonly dailyRevenue = signal(0);
  readonly cart = signal(new Map<number, number>());
  readonly search = signal('');
  readonly apiStatus = signal<'connecting' | 'connected' | 'disconnected'>('connecting');
  readonly formError = signal('');
  readonly isSavingProduct = signal(false);
  readonly isReceivingStock = signal(false);
  readonly isCheckingOut = signal(false);
  readonly toasts = signal<Toast[]>([]);
  readonly lowStockThreshold = App.LOW_STOCK_THRESHOLD;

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
    this.cartLines().reduce((subtotal, line) => subtotal + line.product.price * line.quantity, 0),
  );
  readonly cartTax = computed(
    () => Math.round((this.cartSubtotal() * App.TAX_RATE + Number.EPSILON) * 100) / 100,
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

  form = { name: '', price: '', quantity: '' };
  stockForm = { quantity: '' };
  receivingProduct: Product | null = null;
  editingId: number | null = null;

  constructor(private readonly storeApi: StoreApiService) {}

  ngOnInit(): void {
    void this.refreshAll().catch((error: unknown) => this.showToast(this.errorMessage(error), 'error'));
  }

  money(value: number): string {
    return this.currency.format(Number(value) || 0);
  }

  dateTime(value: string): string {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? '—' : date.toLocaleString();
  }

  productInitial(name: string): string {
    return name.trim().charAt(0).toLocaleUpperCase() || '?';
  }

  saleItemsText(sale: Sale): string {
    return sale.items.map((item) => `${item.productName} × ${item.quantity}`).join(', ');
  }

  setSearch(event: Event): void {
    this.search.set((event.target as HTMLInputElement).value);
  }

  async refreshAll(): Promise<void> {
    const [products, lowStock, sales, revenue] = await Promise.allSettled([
      firstValueFrom(this.storeApi.getProducts()),
      firstValueFrom(this.storeApi.getLowStockProducts()),
      firstValueFrom(this.storeApi.getSales()),
      firstValueFrom(this.storeApi.getDailyRevenue(this.localDateString())),
    ]);
    const failures: string[] = [];

    if (products.status === 'fulfilled') this.products.set(products.value);
    else failures.push(`products: ${this.errorMessage(products.reason)}`);

    if (lowStock.status === 'fulfilled') this.lowStockProducts.set(lowStock.value);
    else failures.push(`low-stock alerts: ${this.errorMessage(lowStock.reason)}`);

    if (sales.status === 'fulfilled') this.sales.set(sales.value);
    else failures.push(`sales history: ${this.errorMessage(sales.reason)}`);

    if (revenue.status === 'fulfilled') this.dailyRevenue.set(revenue.value);
    else failures.push(`today's revenue: ${this.errorMessage(revenue.reason)}`);

    this.syncCartWithProducts();
    this.apiStatus.set(failures.length ? 'disconnected' : 'connected');
    if (failures.length) throw new Error(failures.join(' '));
  }

  openProductDialog(product?: Product): void {
    this.editingId = product?.id ?? null;
    this.form = product
      ? { name: product.name, price: String(product.price), quantity: String(product.quantity) }
      : { name: '', price: '', quantity: '' };
    this.formError.set('');
    this.productDialog?.nativeElement.showModal();
    this.productNameInput?.nativeElement.focus();
  }

  closeProductDialog(): void {
    this.productDialog?.nativeElement.close();
  }

  openStockDialog(product: Product): void {
    this.receivingProduct = product;
    this.stockForm = { quantity: '' };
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
    const request: StockReceiptRequest = { quantity: Number(this.stockForm.quantity) };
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
      price: Number(this.form.price),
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

  addToCart(product: Product): void {
    if (product.quantity < 1) {
      this.showToast('This product is currently out of stock.', 'error');
      return;
    }

    const currentQuantity = this.cart().get(product.id) ?? 0;
    if (currentQuantity >= product.quantity) {
      this.showToast(`Only ${product.quantity} unit(s) of ${product.name} are in stock.`, 'error');
      return;
    }

    this.cart.update((current) => {
      const next = new Map(current);
      next.set(product.id, currentQuantity + 1);
      return next;
    });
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

    this.isCheckingOut.set(true);
    try {
      await firstValueFrom(this.storeApi.createBill({ items }));
      this.cart.set(new Map());
      this.showToast('Checkout complete. The sale has been recorded.');
    } catch (error: unknown) {
      this.showToast(this.errorMessage(error), 'error');
      return;
    } finally {
      this.isCheckingOut.set(false);
    }

    await this.refreshAfterAction('Checkout completed');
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
        if (product && product.quantity > 0) {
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

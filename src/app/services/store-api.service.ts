import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { map, of, switchMap, tap } from 'rxjs';
import type {
  BillRequest,
  BatchAlert,
  CsrfTokenResponse,
  Product,
  ProductRequest,
  PurchaseOrder,
  PurchaseOrderReceiptRequest,
  PurchaseOrderRequest,
  Sale,
  SalesAnalytics,
  Employee,
  Supplier,
  SupplierRequest,
  StockReceiptRequest,
  StoreUser,
} from '../models/store.models';
import { AuthSessionService } from './auth-session.service';
import { RuntimeConfigService } from './runtime-config.service';

@Injectable({ providedIn: 'root' })
export class StoreApiService {
  private readonly http = inject(HttpClient);
  private readonly runtimeConfig = inject(RuntimeConfigService);
  private readonly authSession = inject(AuthSessionService);

  getCurrentUser(): Observable<StoreUser> {
    return this.ensureCsrfToken().pipe(switchMap(() => this.http.get<StoreUser>(this.apiUrl('/api/auth/me'))));
  }

  login(username: string, password: string): Observable<StoreUser> {
    return this.ensureCsrfToken().pipe(
      switchMap(() => this.http.post<StoreUser>(this.apiUrl('/api/auth/login'), { username, password })),
    );
  }

  logout(): Observable<void> {
    return this.ensureCsrfToken().pipe(
      switchMap(() => this.http.post<void>(this.apiUrl('/api/auth/logout'), {})),
      tap(() => this.authSession.csrfToken = null),
    );
  }

  private ensureCsrfToken(): Observable<string> {
    if (this.authSession.csrfToken) return of(this.authSession.csrfToken);
    return this.http.get<CsrfTokenResponse>(this.apiUrl('/api/auth/csrf')).pipe(
      map((response) => response.token),
      tap((token) => this.authSession.csrfToken = token),
    );
  }

  getProducts(): Observable<Product[]> {
    return this.http.get<Product[]>(this.apiUrl('/api/products'));
  }

  getProductByBarcode(barcode: string): Observable<Product> {
    return this.http.get<Product>(this.apiUrl('/api/products/barcode'), { params: { barcode } });
  }

  getLowStockProducts(): Observable<Product[]> {
    return this.http.get<Product[]>(this.apiUrl('/api/inventory/low-stock'));
  }

  getExpiringBatches(): Observable<BatchAlert[]> {
    return this.http.get<BatchAlert[]>(this.apiUrl('/api/inventory/expiring'));
  }

  getExpiredBatches(): Observable<BatchAlert[]> {
    return this.http.get<BatchAlert[]>(this.apiUrl('/api/inventory/expired'));
  }

  receiveStock(productId: number, request: StockReceiptRequest): Observable<Product> {
    return this.http.post<Product>(this.apiUrl(`/api/inventory/${productId}/receive`), request);
  }

  getSales(): Observable<Sale[]> {
    return this.http.get<Sale[]>(this.apiUrl('/api/sales'));
  }

  getSaleReceipt(id: number): Observable<Sale> {
    return this.http.get<Sale>(this.apiUrl(`/api/sales/${id}/receipt`));
  }

  getDailyRevenue(date: string): Observable<number> {
    return this.http.get<number>(this.apiUrl('/api/sales/daily-revenue'), { params: { date } });
  }

  getSalesAnalytics(): Observable<SalesAnalytics> {
    return this.http.get<SalesAnalytics>(this.apiUrl('/api/analytics/dashboard'));
  }

  getSuppliers(): Observable<Supplier[]> {
    return this.http.get<Supplier[]>(this.apiUrl('/api/suppliers'));
  }

  getSupplierPurchaseOrders(id: number): Observable<PurchaseOrder[]> {
    return this.http.get<PurchaseOrder[]>(this.apiUrl(`/api/suppliers/${id}/purchase-orders`));
  }

  createSupplier(request: SupplierRequest): Observable<Supplier> {
    return this.http.post<Supplier>(this.apiUrl('/api/suppliers'), request);
  }

  updateSupplier(id: number, request: SupplierRequest): Observable<Supplier> {
    return this.http.put<Supplier>(this.apiUrl(`/api/suppliers/${id}`), request);
  }

  getPurchaseOrders(): Observable<PurchaseOrder[]> {
    return this.http.get<PurchaseOrder[]>(this.apiUrl('/api/purchase-orders'));
  }

  createPurchaseOrder(request: PurchaseOrderRequest): Observable<PurchaseOrder> {
    return this.http.post<PurchaseOrder>(this.apiUrl('/api/purchase-orders'), request);
  }

  receivePurchaseOrder(id: number, request: PurchaseOrderReceiptRequest): Observable<PurchaseOrder> {
    return this.http.post<PurchaseOrder>(this.apiUrl(`/api/purchase-orders/${id}/receive`), request);
  }

  getEmployees(): Observable<Employee[]> {
    return this.http.get<Employee[]>(this.apiUrl('/api/employees'));
  }

  createEmployee(request: { username: string; password: string; role: StoreUser['role'] }): Observable<Employee> {
    return this.http.post<Employee>(this.apiUrl('/api/employees'), request);
  }

  updateEmployee(
    id: number,
    request: { role: StoreUser['role']; enabled: boolean; password?: string },
  ): Observable<Employee> {
    return this.http.put<Employee>(this.apiUrl(`/api/employees/${id}`), request);
  }

  createProduct(request: ProductRequest): Observable<Product> {
    return this.http.post<Product>(this.apiUrl('/api/products'), request);
  }

  updateProduct(id: number, request: ProductRequest): Observable<Product> {
    return this.http.put<Product>(this.apiUrl(`/api/products/${id}`), request);
  }

  deleteProduct(id: number): Observable<void> {
    return this.http.delete<void>(this.apiUrl(`/api/products/${id}`));
  }

  createBill(request: BillRequest): Observable<Sale> {
    return this.http.post<Sale>(this.apiUrl('/api/bills'), request);
  }

  private apiUrl(path: string): string {
    return `${this.runtimeConfig.apiBaseUrl}${path}`;
  }
}

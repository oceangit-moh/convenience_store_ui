import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import type {
  BillRequest,
  Product,
  ProductRequest,
  Sale,
  StockReceiptRequest,
} from '../models/store.models';
import { RuntimeConfigService } from './runtime-config.service';

@Injectable({ providedIn: 'root' })
export class StoreApiService {
  private readonly http = inject(HttpClient);
  private readonly runtimeConfig = inject(RuntimeConfigService);

  getProducts(): Observable<Product[]> {
    return this.http.get<Product[]>(this.apiUrl('/api/products'));
  }

  getLowStockProducts(): Observable<Product[]> {
    return this.http.get<Product[]>(this.apiUrl('/api/inventory/low-stock'));
  }

  receiveStock(productId: number, request: StockReceiptRequest): Observable<Product> {
    return this.http.post<Product>(this.apiUrl(`/api/inventory/${productId}/receive`), request);
  }

  getSales(): Observable<Sale[]> {
    return this.http.get<Sale[]>(this.apiUrl('/api/sales'));
  }

  getDailyRevenue(date: string): Observable<number> {
    return this.http.get<number>(this.apiUrl('/api/sales/daily-revenue'), { params: { date } });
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

export interface Product {
  id: number;
  name: string;
  barcode: string | null;
  purchasePrice: number | null;
  sellingPrice: number;
  brand: string | null;
  supplier: string | null;
  expiryDate: string | null;
  lowStockThreshold: number;
  active: boolean;
  taxCategory: string;
  category: string;
  /** Legacy alias retained for existing API clients. */
  price: number;
  quantity: number;
}

export interface ProductRequest {
  name: string;
  barcode: string;
  purchasePrice: number | null;
  sellingPrice: number;
  brand: string;
  supplier: string;
  expiryDate: string | null;
  lowStockThreshold: number;
  active: boolean;
  clearPurchasePrice: boolean;
  clearExpiryDate: boolean;
  taxCategory: string;
  category: string;
  /** Sent alongside sellingPrice for older API integrations. */
  price: number;
  quantity: number;
}

export interface StockReceiptRequest {
  quantity: number;
  expiryDate?: string | null;
  purchasePrice?: number | null;
}

export interface BatchAlert {
  batchId: number;
  productId: number;
  productName: string;
  quantity: number;
  expiryDate: string;
  daysUntilExpiry: number;
}

export interface StoreUser {
  username: string;
  role: 'ADMIN' | 'CASHIER';
}

export interface CsrfTokenResponse {
  token: string;
}

export interface Supplier {
  id: number;
  name: string;
  contactName: string | null;
  email: string | null;
  phone: string | null;
  address: string | null;
  active: boolean;
}

export interface SupplierRequest {
  name: string;
  contactName: string;
  email: string;
  phone: string;
  address: string;
}

export interface PurchaseOrderItem {
  id: number;
  productId: number;
  productName: string;
  quantityOrdered: number;
  quantityReceived: number;
  quantityOutstanding: number;
  unitCost: number;
}

export interface PurchaseOrder {
  id: number;
  orderNumber: string;
  supplierId: number;
  supplierName: string;
  createdAt: string;
  status: 'OPEN' | 'PARTIALLY_RECEIVED' | 'RECEIVED';
  items: PurchaseOrderItem[];
}

export interface PurchaseOrderRequest {
  supplierId: number;
  items: Array<{ productId: number; quantity: number; unitCost: number }>;
}

export interface PurchaseOrderReceiptRequest {
  items: Array<{ purchaseOrderItemId: number; quantity: number; expiryDate: string | null }>;
}

export interface Employee {
  id: number;
  username: string;
  role: 'ADMIN' | 'CASHIER';
  enabled: boolean;
  createdAt: string;
}

export interface SaleItem {
  productName: string;
  category: string | null;
  unitPrice: number;
  quantity: number;
  lineTotal: number;
  taxCategory: string | null;
  taxRate: number | null;
  discountAmount: number;
  taxAmount: number;
}

export interface AnalyticsSummary {
  asOfDate: string;
  dailyRevenue: number;
  monthlyRevenue: number;
  dailyGrossProfit: number;
  monthlyGrossProfit: number;
  totalTransactions: number;
  averageBillAmount: number;
}

export interface TopSellingProduct {
  productId: number | null;
  productName: string;
  unitsSold: number;
  netSales: number;
}

export interface TopProfitableProduct {
  productId: number | null;
  productName: string;
  grossProfit: number;
}

export interface CategorySales {
  category: string;
  unitsSold: number;
  netSales: number;
}

export interface SalesAnalytics {
  summary: AnalyticsSummary;
  topSellingProducts: TopSellingProduct[];
  topProfitableProducts: TopProfitableProduct[];
  categorySales: CategorySales[];
}

export type PaymentMethod = 'CASH' | 'CARD' | 'MOBILE' | 'OTHER';

export interface Sale {
  id: number;
  billNumber: string | null;
  storeName: string | null;
  createdAt: string;
  items: SaleItem[];
  subtotal: number;
  discount: number;
  tax: number;
  total: number;
  paymentMethod: PaymentMethod | null;
}

export interface BillRequest {
  items: Array<{
    productId: number;
    quantity: number;
  }>;
  discount: number;
  paymentMethod: PaymentMethod;
}

export interface CartLine {
  product: Product;
  quantity: number;
}

export interface Toast {
  id: number;
  message: string;
  type: 'success' | 'error';
}

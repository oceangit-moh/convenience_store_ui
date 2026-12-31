export interface Product {
  id: number;
  name: string;
  price: number;
  quantity: number;
}

export interface ProductRequest {
  name: string;
  price: number;
  quantity: number;
}

export interface StockReceiptRequest {
  quantity: number;
}

export interface SaleItem {
  productName: string;
  unitPrice: number;
  quantity: number;
  lineTotal: number;
}

export interface Sale {
  id: number;
  createdAt: string;
  items: SaleItem[];
  subtotal: number;
  tax: number;
  total: number;
}

export interface BillRequest {
  items: Array<{
    productId: number;
    quantity: number;
  }>;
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

import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { App } from './app';
import type { Product } from './models/store.models';
import { StoreApiService } from './services/store-api.service';

describe('App', () => {
  const product: Product = {
    id: 1,
    name: 'Coffee',
    price: 2.5,
    quantity: 20,
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [App],
      providers: [
        {
          provide: StoreApiService,
          useValue: {
            getProducts: () => of([product]),
            getLowStockProducts: () => of([]),
            getSales: () => of([]),
            getDailyRevenue: () => of(0),
            createProduct: () => of(product),
            updateProduct: () => of(product),
            deleteProduct: () => of(void 0),
            createBill: () => of({
              id: 1,
              createdAt: '2026-12-30T12:00:00',
              items: [],
              subtotal: 0,
              tax: 0,
              total: 0,
            }),
          },
        },
      ],
    })
      .compileComponents();
  });

  it('should render inventory returned by the store API', async () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    const app = fixture.componentInstance;
    await app.refreshAll();
    app.addToCart(product);
    fixture.detectChanges();
    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.querySelector('h1')?.textContent).toContain('Good day, Store Manager');
    expect(compiled.querySelector('.product-name')?.textContent).toContain('Coffee');
    expect(compiled.querySelector('.metric-value')?.textContent).toContain('1');
    expect(compiled.querySelector('.cart-count')?.textContent).toContain('1 item');
    expect(compiled.querySelector('.cart-total strong')?.textContent).toBe('$2.71');
  });
});

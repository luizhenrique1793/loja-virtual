import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { Layout, MissingPage } from './ui'
import { CatalogProvider, ProductEditor, ProductList } from './products'
import { StockMovementList } from './stock'
import { AccessProvider } from './access'
import { LoginPage, PasswordRecoveryPage } from './login'
import { UserEditor, UserList } from './users'
import { MarketingHub, MarketingReport, SeoMetatags, SeoRobots, SeoSitemap } from './marketing'
import { InvoiceDetail, InvoiceList } from './invoices'
import { CorrectionList, InvalidationPage } from './fiscal-records'
import { CertificatePage, FiscalOperationsPage, FiscalSettingsPage } from './fiscal-settings'
import { OrderDetail, OrderList } from './orders'
import { ShipmentDetail, ShippingQueue } from './expedition'
import { CostSettingsPage, PriceSimulatorPage, ProfitReport, Receivables } from './profit'
import { CustomerAddresses, CustomerArea, CustomerLogin, CustomerOrderDetail, CustomerOrders, CustomerOverview, CustomerPasswordRecovery, CustomerProfile, PublicTracking } from './customer-account'
import { CustomerDetail, CustomerList } from './customers'
import { Overview } from './overview'
import { CartDetail, CartList } from './carts'
import { CouponEditor, CouponList } from './coupons'
import { CategoryEditor, CategoryList } from './categories'
import { AttributeEditor, AttributeList } from './product-attributes'
import { ProgressiveEditor, ProgressiveList, Promotions } from './promotions'
import { ReviewDetail, ReviewList } from './reviews'
import { InstitutionalPageEditor, InstitutionalPages, StoreSettings } from './settings'
import { PreferenceEditor } from './preference-editor'
import { DomainSettings } from './domain-settings'
import { PaymentSettingsPage } from './payment-settings'
import { ShippingSettingsPage } from './shipping-settings'
import { ThemeSettings } from './theme-settings'
import { CheckoutDemo } from './checkout-demo'
import { StorefrontCatalog, StorefrontCategory, StorefrontCoupons, StorefrontLayout, StorefrontProduct } from './storefront'
import { StorefrontCartProvider } from './storefront-cart'
import { productPreferences, purchasePreferences, storeProfile } from './store-preferences'
import '@fontsource-variable/inter'
import '@fontsource/jetbrains-mono/latin-500.css'
import './tokens.css'
import './styles.css'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
     <AccessProvider>
      <CatalogProvider>
       <StorefrontCartProvider>
        <Routes>
          <Route path="entrar" element={<LoginPage />} />
          <Route path="recuperar-senha" element={<PasswordRecoveryPage />} />
          <Route path="checkout-demo" element={<CheckoutDemo />} />
          <Route path="loja-teste" element={<StorefrontLayout />}>
            <Route index element={<StorefrontCatalog />} />
            <Route path="categoria/:category" element={<StorefrontCategory />} />
            <Route path="cupons" element={<StorefrontCoupons />} />
            <Route path="produto/:id" element={<StorefrontProduct />} />
            <Route path="rastreio" element={<PublicTracking />} />
            <Route path="conta/entrar" element={<CustomerLogin />} />
            <Route path="conta/recuperar-senha" element={<CustomerPasswordRecovery />} />
            <Route path="conta" element={<CustomerArea />}>
              <Route index element={<CustomerOverview />} />
              <Route path="pedidos" element={<CustomerOrders />} />
              <Route path="pedidos/:id" element={<CustomerOrderDetail />} />
              <Route path="enderecos" element={<CustomerAddresses />} />
              <Route path="dados" element={<CustomerProfile />} />
            </Route>
          </Route>
          <Route element={<Layout />}>
            <Route index element={<Navigate to="/visao-geral" replace />} />
            <Route path="visao-geral" element={<Overview />} />
            <Route path="produtos" element={<ProductList />} />
            <Route path="produtos/novo" element={<ProductEditor />} />
            <Route path="produtos/estoque" element={<StockMovementList />} />
            <Route path="produtos/categorias" element={<CategoryList />} />
            <Route path="produtos/categorias/nova" element={<CategoryEditor />} />
            <Route path="produtos/categorias/:id" element={<CategoryEditor />} />
            <Route path="produtos/marcas" element={<AttributeList kind="brands" />} />
            <Route path="produtos/marcas/nova" element={<AttributeEditor kind="brands" />} />
            <Route path="produtos/marcas/:id" element={<AttributeEditor kind="brands" />} />
            <Route path="produtos/caracteristicas" element={<AttributeList kind="attributes" />} />
            <Route path="produtos/caracteristicas/nova" element={<AttributeEditor kind="attributes" />} />
            <Route path="produtos/caracteristicas/:id" element={<AttributeEditor kind="attributes" />} />
            <Route path="produtos/:id/editar" element={<ProductEditor />} />
            <Route path="pedidos" element={<OrderList />} />
            <Route path="pedidos/:id" element={<OrderDetail />} />
            <Route path="expedicao" element={<ShippingQueue />} />
            <Route path="rentabilidade" element={<ProfitReport />} />
            <Route path="rentabilidade/recebimentos" element={<Receivables />} />
            <Route path="rentabilidade/simulador" element={<PriceSimulatorPage />} />
            <Route path="expedicao/:id" element={<ShipmentDetail />} />
            <Route path="notas-fiscais" element={<InvoiceList />} />
            <Route path="notas-fiscais/correcoes" element={<CorrectionList />} />
            <Route path="notas-fiscais/inutilizacoes" element={<InvalidationPage />} />
            <Route path="notas-fiscais/:id" element={<InvoiceDetail />} />
            <Route path="clientes" element={<CustomerList />} />
            <Route path="clientes/:id" element={<CustomerDetail />} />
            <Route path="avaliacoes" element={<ReviewList />} />
            <Route path="avaliacoes/:id" element={<ReviewDetail />} />
            <Route path="carrinhos-abandonados" element={<CartList />} />
            <Route path="carrinhos-abandonados/:id" element={<CartDetail />} />
            <Route path="cupons" element={<CouponList />} />
            <Route path="cupons/novo" element={<CouponEditor />} />
            <Route path="cupons/:id" element={<CouponEditor />} />
            <Route path="promocoes" element={<Promotions />} />
            <Route path="promocoes/progressivos" element={<ProgressiveList />} />
            <Route path="promocoes/progressivos/novo" element={<ProgressiveEditor />} />
            <Route path="promocoes/progressivos/:id" element={<ProgressiveEditor />} />
            <Route path="marketing" element={<MarketingHub />} />
            <Route path="marketing/seo/metatags" element={<SeoMetatags />} />
            <Route path="marketing/seo/sitemap" element={<SeoSitemap />} />
            <Route path="marketing/seo/robots" element={<SeoRobots />} />
            <Route path="marketing/relatorios/:report" element={<MarketingReport />} />
            <Route path="configuracoes" element={<StoreSettings />} />
            <Route path="configuracoes/informacoes" element={<PreferenceEditor key="profile" preferences={storeProfile} />} />
            <Route path="configuracoes/dominios" element={<DomainSettings />} />
            <Route path="configuracoes/produtos" element={<PreferenceEditor key="products" preferences={productPreferences} />} />
            <Route path="configuracoes/compra" element={<PreferenceEditor key="purchase" preferences={purchasePreferences} />} />
            <Route path="configuracoes/pagamentos" element={<PaymentSettingsPage />} />
            <Route path="configuracoes/frete" element={<ShippingSettingsPage />} />
            <Route path="configuracoes/temas" element={<ThemeSettings />} />
            <Route path="configuracoes/notas-fiscais" element={<FiscalSettingsPage />} />
            <Route path="configuracoes/notas-fiscais/naturezas" element={<FiscalOperationsPage />} />
            <Route path="configuracoes/notas-fiscais/certificado" element={<CertificatePage />} />
            <Route path="configuracoes/custos" element={<CostSettingsPage />} />
            <Route path="configuracoes/usuarios" element={<UserList />} />
            <Route path="configuracoes/usuarios/novo" element={<UserEditor />} />
            <Route path="configuracoes/usuarios/:id" element={<UserEditor />} />
            <Route path="configuracoes/paginas-institucionais" element={<InstitutionalPages />} />
            <Route path="configuracoes/paginas-institucionais/nova" element={<InstitutionalPageEditor />} />
            <Route path="configuracoes/paginas-institucionais/:id/editar" element={<InstitutionalPageEditor />} />
            <Route path="*" element={<MissingPage />} />
          </Route>
        </Routes>
       </StorefrontCartProvider>
      </CatalogProvider>
     </AccessProvider>
    </BrowserRouter>
  </StrictMode>,
)

/**
 * Drizzle ORM Schema — SQLite dialect (used by @libsql/client on both desktop and server)
 * All monetary values stored in paisa/cents (integer). Divide by 100 at display layer.
 * Text dates use ISO-8601 format: YYYY-MM-DD or full timestamptz string.
 */
import { sqliteTable, integer, real, text, blob, index, uniqueIndex } from 'drizzle-orm/sqlite-core'
import { sql } from 'drizzle-orm'

// ── Date helpers ──────────────────────────────────────────────────────────────
const now = sql`(strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))`

// ── Branches ──────────────────────────────────────────────────────────────────
export const branches = sqliteTable('branches', {
  id:        integer('id').primaryKey({ autoIncrement: true }),
  name:      text('name').notNull(),
  address:   text('address').default(''),
  phone:     text('phone').default(''),
  // Short code used in per-branch invoice numbers, e.g. 'BR1' → BR1-INV-00042.
  // Empty = branch uses the global numbering sequence.
  code:       text('code').notNull().default(''),
  // Last assigned per-branch invoice sequence number (0 = none yet)
  invoiceSeq: integer('invoice_seq').notNull().default(0),
  isDefault: integer('is_default', { mode: 'boolean' }).notNull().default(true),
  isActive:  integer('is_active',  { mode: 'boolean' }).notNull().default(true),
  createdAt: text('created_at').notNull().default(now),
})

// ── Users ─────────────────────────────────────────────────────────────────────
export const users = sqliteTable('users', {
  id:           integer('id').primaryKey({ autoIncrement: true }),
  username:     text('username').notNull().unique(),
  passwordHash: text('password_hash').notNull(),
  displayName:  text('display_name').notNull(),
  role:         text('role').notNull().default('cashier'), // owner|admin|cashier|viewer
  branchId:     integer('branch_id').references(() => branches.id),
  isActive:     integer('is_active', { mode: 'boolean' }).notNull().default(true),
  pinHash:      text('pin_hash'),
  lastLoginAt:  text('last_login_at'),
  version:      integer('version').notNull().default(0),
  createdAt:    text('created_at').notNull().default(now),
  updatedAt:    text('updated_at').notNull().default(now),
})

// ── Settings (singleton, id always = 1) ──────────────────────────────────────
export const settings = sqliteTable('settings', {
  id:                 integer('id').primaryKey().default(1),
  businessName:       text('business_name').notNull().default('My Business'),
  businessAddress:    text('business_address').default(''),
  businessPhone:      text('business_phone').default(''),
  businessEmail:      text('business_email').default(''),
  businessTaxId:      text('business_tax_id').default(''),
  businessLogo:       blob('business_logo'),
  currencyCode:       text('currency_code').notNull().default('INR'),
  currencySymbol:     text('currency_symbol').notNull().default('₹'),
  taxLabel:           text('tax_label').notNull().default('Tax'),
  // Tax rate stored in basis points: 1750 = 17.50%
  defaultTaxRate:     integer('default_tax_rate').notNull().default(0),
  invoicePrefix:      text('invoice_prefix').notNull().default('INV'),
  purchasePrefix:     text('purchase_prefix').notNull().default('PO'),
  invoiceTerms:       text('invoice_terms').default('Thank you for your business!'),
  lowStockThreshold:  integer('low_stock_threshold').notNull().default(10),
  backupPath:         text('backup_path').default(''),
  autoBackupEnabled:  integer('auto_backup_enabled', { mode: 'boolean' }).notNull().default(false),
  autoBackupInterval: integer('auto_backup_interval').notNull().default(7),
  theme:              text('theme').notNull().default('dark'),  // light|dark|system
  language:           text('language').notNull().default('en'), // en|ur|ar
  fiscalYearStart:    text('fiscal_year_start').notNull().default('04-01'), // MM-DD
  posMode:            integer('pos_mode', { mode: 'boolean' }).notNull().default(false),
  // Bank details (shown on invoices)
  bankName:           text('bank_name').default(''),
  bankAccountNumber:  text('bank_account_number').default(''),
  bankIfscCode:       text('bank_ifsc_code').default(''),
  bankBranch:         text('bank_branch').default(''),
  // Udyam / MSME registration number (shown on invoices)
  udyamNumber:        text('udyam_number').default(''),
  // SMS gateway configuration (Fast2SMS / MSG91)
  smsApiKey:          text('sms_api_key').default(''),
  smsSenderId:        text('sms_sender_id').default('TRDBOK'),
  smsTemplate:        text('sms_template').default('Dear {{name}}, your invoice {{invoice}} of {{amount}} is {{status}}. Balance due: {{balance}}. Thank you!'),
  // WhatsApp delivery: manual opens wa.me, cloud_api sends PDFs via WhatsApp Business Cloud API
  whatsappMode:          text('whatsapp_mode').notNull().default('manual'),
  whatsappPhoneNumberId: text('whatsapp_phone_number_id').default(''),
  whatsappAccessToken:   text('whatsapp_access_token').default(''),
  // Invoice template customisation
  invoiceTemplate:    text('invoice_template').notNull().default('classic'), // classic|modern|minimal|compact|elegant|custom
  invoiceAccentColor: text('invoice_accent_color').notNull().default('#8B7355'), // hex color
  invoiceFont:        text('invoice_font').notNull().default('helvetica'),       // helvetica|courier|times
  // Custom invoice layout (JSON InvoiceLayoutConfig) — used when invoiceTemplate = 'custom'
  invoiceLayout:      text('invoice_layout').notNull().default(''),
  // Google Drive cloud backup (client ID only — refresh token stored in safeStorage)
  googleClientId:     text('google_client_id').default(''),
  // UPI payment QR code
  upiId:              text('upi_id').default(''),
  // Custom invoice footer message
  invoiceFooter:      text('invoice_footer').default('Thank you for your business!'),
  updatedAt:          text('updated_at').notNull().default(now),
})

// ── Categories ────────────────────────────────────────────────────────────────
export const categories = sqliteTable('categories', {
  id:          integer('id').primaryKey({ autoIncrement: true }),
  name:        text('name').notNull().unique(),
  description: text('description').default(''),
  color:       text('color').notNull().default('#6366f1'),
  sortOrder:   integer('sort_order').notNull().default(0),
  isActive:    integer('is_active', { mode: 'boolean' }).notNull().default(true),
  createdAt:   text('created_at').notNull().default(now),
})

// ── Products ──────────────────────────────────────────────────────────────────
export const products = sqliteTable('products', {
  id:             integer('id').primaryKey({ autoIncrement: true }),
  sku:            text('sku').notNull().unique(),
  barcode:        text('barcode').unique(),
  name:           text('name').notNull(),
  nameUrdu:       text('name_urdu').default(''),
  description:    text('description').default(''),
  categoryId:     integer('category_id').references(() => categories.id),
  unit:           text('unit').notNull().default('pcs'),
  // Money: paisa integers
  costPrice:      integer('cost_price').notNull().default(0),
  sellingPrice:   integer('selling_price').notNull().default(0),
  wholesalePrice: integer('wholesale_price').notNull().default(0),
  mrp:            integer('mrp').notNull().default(0),
  // Tax rate in basis points; null = use settings default
  taxRate:        integer('tax_rate'),
  quantity:       real('quantity').notNull().default(0),
  reservedQty:    real('reserved_qty').notNull().default(0),
  minStock:       real('min_stock').notNull().default(0),
  maxStock:       real('max_stock'),
  location:       text('location').default(''),
  hsnCode:        text('hsn_code').default(''),
  image:          blob('image'),
  isActive:       integer('is_active', { mode: 'boolean' }).notNull().default(true),
  deletedAt:      text('deleted_at'),
  version:        integer('version').notNull().default(0),
  createdBy:      integer('created_by').references(() => users.id),
  branchId:       integer('branch_id').references(() => branches.id),
  createdAt:      text('created_at').notNull().default(now),
  updatedAt:      text('updated_at').notNull().default(now),
}, (table) => ({
  productsBranchDeletedIdx: index('products_branch_deleted_idx').on(table.branchId, table.deletedAt),
  productsBranchSkuIdx: index('products_branch_sku_idx').on(table.branchId, table.sku),
}))

export const productStocks = sqliteTable('product_stocks', {
  id:          integer('id').primaryKey({ autoIncrement: true }),
  productId:   integer('product_id').notNull().references(() => products.id),
  branchId:    integer('branch_id').notNull().references(() => branches.id),
  quantity:    real('quantity').notNull().default(0),
  reservedQty: real('reserved_qty').notNull().default(0),
  minStock:    real('min_stock').notNull().default(0),
  maxStock:    real('max_stock'),
  location:    text('location').default(''),
  updatedAt:   text('updated_at').notNull().default(now),
}, (table) => ({
  productStocksProductBranchUnique: uniqueIndex('product_stocks_product_branch_unique').on(table.productId, table.branchId),
  productStocksBranchProductIdx: index('product_stocks_branch_product_idx').on(table.branchId, table.productId),
  productStocksBranchLowIdx: index('product_stocks_branch_low_idx').on(table.branchId, table.quantity, table.minStock),
}))

// ── Suppliers ─────────────────────────────────────────────────────────────────
export const suppliers = sqliteTable('suppliers', {
  id:             integer('id').primaryKey({ autoIncrement: true }),
  name:           text('name').notNull(),
  companyName:    text('company_name').default(''),
  phone:          text('phone').default(''),
  phone2:         text('phone2').default(''),
  email:          text('email').default(''),
  address:        text('address').default(''),
  city:           text('city').default(''),
  taxId:          text('tax_id').default(''),
  creditLimit:    integer('credit_limit').notNull().default(0),
  creditDays:     integer('credit_days').notNull().default(0),
  openingBalance: integer('opening_balance').notNull().default(0),
  balance:        integer('balance').notNull().default(0),
  notes:          text('notes').default(''),
  // Bank details
  bankName:       text('bank_name').default(''),
  bankAccountNumber: text('bank_account_number').default(''),
  bankIfscCode:   text('bank_ifsc_code').default(''),
  bankBranch:     text('bank_branch').default(''),
  branchId:       integer('branch_id').references(() => branches.id),
  isActive:       integer('is_active', { mode: 'boolean' }).notNull().default(true),
  deletedAt:      text('deleted_at'),
  createdAt:      text('created_at').notNull().default(now),
  updatedAt:      text('updated_at').notNull().default(now),
}, (table) => ({
  suppliersBranchDeletedIdx: index('suppliers_branch_deleted_idx').on(table.branchId, table.deletedAt),
  suppliersBranchPhoneIdx: index('suppliers_branch_phone_idx').on(table.branchId, table.phone),
}))

// ── Customers ─────────────────────────────────────────────────────────────────
export const customers = sqliteTable('customers', {
  id:             integer('id').primaryKey({ autoIncrement: true }),
  name:           text('name').notNull(),
  companyName:    text('company_name').default(''),
  phone:          text('phone').default(''),
  phone2:         text('phone2').default(''),
  email:          text('email').default(''),
  address:        text('address').default(''),
  city:           text('city').default(''),
  taxId:          text('tax_id').default(''),
  panNumber:      text('pan_number').default(''),
  customerType:   text('customer_type').notNull().default('retail'), // retail|wholesale|vip
  creditLimit:    integer('credit_limit').notNull().default(0),
  creditDays:     integer('credit_days').notNull().default(0),
  openingBalance: integer('opening_balance').notNull().default(0),
  balance:        integer('balance').notNull().default(0),
  loyaltyPoints:  integer('loyalty_points').notNull().default(0),
  // Excluded from automated payment-reminder sends when true
  reminderOptOut: integer('reminder_opt_out', { mode: 'boolean' }).notNull().default(false),
  notes:          text('notes').default(''),
  // Bank details
  bankName:          text('bank_name').default(''),
  bankAccountNumber: text('bank_account_number').default(''),
  bankIfscCode:      text('bank_ifsc_code').default(''),
  bankBranch:        text('bank_branch').default(''),
  branchId:       integer('branch_id').references(() => branches.id),
  isActive:       integer('is_active', { mode: 'boolean' }).notNull().default(true),
  deletedAt:      text('deleted_at'),
  createdAt:      text('created_at').notNull().default(now),
  updatedAt:      text('updated_at').notNull().default(now),
}, (table) => ({
  customersBranchDeletedIdx: index('customers_branch_deleted_idx').on(table.branchId, table.deletedAt),
  customersBranchPhoneIdx: index('customers_branch_phone_idx').on(table.branchId, table.phone),
}))

// ── Purchase Invoices ─────────────────────────────────────────────────────────
export const purchaseInvoices = sqliteTable('purchase_invoices', {
  id:             integer('id').primaryKey({ autoIncrement: true }),
  invoiceNo:      text('invoice_no').notNull().unique(),
  supplierId:     integer('supplier_id').references(() => suppliers.id),
  supplierRef:    text('supplier_ref').default(''),
  branchId:       integer('branch_id').references(() => branches.id),
  invoiceDate:    text('invoice_date').notNull(),
  dueDate:        text('due_date'),
  // status: draft|confirmed|paid|partial|cancelled
  status:         text('status').notNull().default('confirmed'),
  subtotal:       integer('subtotal').notNull().default(0),
  discountType:   text('discount_type').notNull().default('fixed'),  // fixed|percent
  discountValue:  integer('discount_value').notNull().default(0),
  discountAmount: integer('discount_amount').notNull().default(0),
  taxAmount:      integer('tax_amount').notNull().default(0),
  shippingCost:   integer('shipping_cost').notNull().default(0),
  total:          integer('total').notNull().default(0),
  amountPaid:     integer('amount_paid').notNull().default(0),
  notes:          text('notes').default(''),
  createdBy:      integer('created_by').references(() => users.id),
  deletedAt:      text('deleted_at'),
  version:        integer('version').notNull().default(0),
  // Multi-currency display fields (amounts stored in INR paise)
  currency:       text('currency').notNull().default('INR'),
  exchangeRate:   real('exchange_rate').notNull().default(1),
  createdAt:      text('created_at').notNull().default(now),
  updatedAt:      text('updated_at').notNull().default(now),
}, (table) => ({
  purchaseInvoicesBranchDateDeletedIdx: index('purchase_invoices_branch_date_deleted_idx').on(table.branchId, table.invoiceDate, table.deletedAt),
  purchaseInvoicesBranchStatusIdx: index('purchase_invoices_branch_status_idx').on(table.branchId, table.status),
  purchaseInvoicesSupplierDeletedIdx: index('purchase_invoices_supplier_deleted_idx').on(table.supplierId, table.deletedAt),
}))

export const purchaseInvoiceItems = sqliteTable('purchase_invoice_items', {
  id:             integer('id').primaryKey({ autoIncrement: true }),
  invoiceId:      integer('invoice_id').notNull().references(() => purchaseInvoices.id),
  productId:      integer('product_id').references(() => products.id),
  productName:    text('product_name').notNull(),
  sku:            text('sku').notNull(),
  unit:           text('unit').notNull().default('pcs'),
  quantity:       real('quantity').notNull(),
  costPrice:      integer('cost_price').notNull(),
  discountAmount: integer('discount_amount').notNull().default(0),
  taxRate:        integer('tax_rate').notNull().default(0),
  taxAmount:      integer('tax_amount').notNull().default(0),
  lineTotal:      integer('line_total').notNull(),
  sortOrder:      integer('sort_order').notNull().default(0),
  hsnCode:        text('hsn_code').default(''),
  serialNumbers:  text('serial_numbers').notNull().default(''),
})

// ── Sale Invoices ─────────────────────────────────────────────────────────────
export const saleInvoices = sqliteTable('sale_invoices', {
  id:             integer('id').primaryKey({ autoIncrement: true }),
  invoiceNo:      text('invoice_no').notNull().unique(),
  customerId:     integer('customer_id').references(() => customers.id),
  branchId:       integer('branch_id').references(() => branches.id),
  invoiceDate:    text('invoice_date').notNull(),
  dueDate:        text('due_date'),
  // invoice_type: retail|wholesale|pos
  invoiceType:    text('invoice_type').notNull().default('retail'),
  // status: draft|confirmed|paid|partial|cancelled|returned
  status:         text('status').notNull().default('confirmed'),
  subtotal:       integer('subtotal').notNull().default(0),
  discountType:   text('discount_type').notNull().default('fixed'),
  discountValue:  integer('discount_value').notNull().default(0),
  discountAmount: integer('discount_amount').notNull().default(0),
  taxAmount:      integer('tax_amount').notNull().default(0),
  total:          integer('total').notNull().default(0),
  amountPaid:     integer('amount_paid').notNull().default(0),
  changeGiven:    integer('change_given').notNull().default(0),
  paymentMethod:  text('payment_method').notNull().default('cash'),
  cashReceived:   integer('cash_received').notNull().default(0),
  notes:          text('notes').default(''),
  poReference:    text('po_reference').default(''),
  salesPersonId:  integer('sales_person_id').references(() => users.id),
  createdBy:      integer('created_by').references(() => users.id),
  deletedAt:      text('deleted_at'),
  version:        integer('version').notNull().default(0),
  // Multi-currency display fields (amounts stored in INR paise)
  currency:       text('currency').notNull().default('INR'),
  exchangeRate:   real('exchange_rate').notNull().default(1),
  // E-invoice (GST portal) references — filled after IRP registration
  irn:            text('irn').default(''),
  ackNo:          text('ack_no').default(''),
  ewayBillNo:     text('eway_bill_no').default(''),
  createdAt:      text('created_at').notNull().default(now),
  updatedAt:      text('updated_at').notNull().default(now),
}, (table) => ({
  saleInvoicesBranchDateDeletedIdx: index('sale_invoices_branch_date_deleted_idx').on(table.branchId, table.invoiceDate, table.deletedAt),
  saleInvoicesBranchStatusIdx: index('sale_invoices_branch_status_idx').on(table.branchId, table.status),
  saleInvoicesCustomerDeletedIdx: index('sale_invoices_customer_deleted_idx').on(table.customerId, table.deletedAt),
}))

export const saleInvoiceItems = sqliteTable('sale_invoice_items', {
  id:              integer('id').primaryKey({ autoIncrement: true }),
  invoiceId:       integer('invoice_id').notNull().references(() => saleInvoices.id),
  productId:       integer('product_id').references(() => products.id),
  productName:     text('product_name').notNull(),
  sku:             text('sku').notNull(),
  unit:            text('unit').notNull().default('pcs'),
  quantity:        real('quantity').notNull(),
  sellingPrice:    integer('selling_price').notNull(),
  costPrice:       integer('cost_price').notNull().default(0),
  discountPercent: real('discount_percent').notNull().default(0),
  discountAmount:  integer('discount_amount').notNull().default(0),
  taxRate:         integer('tax_rate').notNull().default(0),
  taxAmount:       integer('tax_amount').notNull().default(0),
  lineTotal:       integer('line_total').notNull(),
  sortOrder:       integer('sort_order').notNull().default(0),
  hsnCode:         text('hsn_code').default(''),
  serialNumbers:   text('serial_numbers').notNull().default(''),
})

// ── Payments ──────────────────────────────────────────────────────────────────
export const payments = sqliteTable('payments', {
  id:            integer('id').primaryKey({ autoIncrement: true }),
  referenceType: text('reference_type').notNull(), // sale|purchase
  referenceId:   integer('reference_id').notNull(),
  amount:        integer('amount').notNull(),
  method:        text('method').notNull().default('cash'), // cash|card|bank_transfer|cheque|credit_note
  reference:     text('reference').default(''),
  paidAt:        text('paid_at').notNull(),
  notes:         text('notes').default(''),
  createdBy:     integer('created_by').references(() => users.id),
  createdAt:     text('created_at').notNull().default(now),
})

// ── Inventory Transactions ────────────────────────────────────────────────────
export const accountingEntries = sqliteTable('accounting_entries', {
  id:            integer('id').primaryKey({ autoIncrement: true }),
  entryGroupId:  text('entry_group_id').notNull(),
  entryDate:     text('entry_date').notNull(),
  accountCode:   text('account_code').notNull(),
  accountName:   text('account_name').notNull(),
  debit:         integer('debit').notNull().default(0),
  credit:        integer('credit').notNull().default(0),
  referenceType: text('reference_type').notNull(),
  referenceId:   integer('reference_id').notNull(),
  branchId:      integer('branch_id').references(() => branches.id),
  memo:          text('memo').default(''),
  createdBy:     integer('created_by').references(() => users.id),
  createdAt:     text('created_at').notNull().default(now),
}, (table) => ({
  accountingEntriesGroupIdx: index('accounting_entries_group_idx').on(table.entryGroupId),
  accountingEntriesRefIdx:   index('accounting_entries_ref_idx').on(table.referenceType, table.referenceId),
  accountingEntriesDateIdx:  index('accounting_entries_date_idx').on(table.entryDate, table.branchId),
}))

export const inventoryTransactions = sqliteTable('inventory_transactions', {
  id:            integer('id').primaryKey({ autoIncrement: true }),
  productId:     integer('product_id').notNull().references(() => products.id),
  // type: purchase|sale|return_in|return_out|adjustment_in|adjustment_out|opening
  type:          text('type').notNull(),
  referenceType: text('reference_type').default(''),
  referenceId:   integer('reference_id'),
  quantity:      real('quantity').notNull(), // positive=in, negative=out
  balanceAfter:  real('balance_after').notNull(),
  unitCost:      integer('unit_cost').notNull().default(0),
  notes:         text('notes').default(''),
  branchId:      integer('branch_id').references(() => branches.id),
  createdBy:     integer('created_by').references(() => users.id),
  createdAt:     text('created_at').notNull().default(now),
})

export const stockTransfers = sqliteTable('stock_transfers', {
  id:              integer('id').primaryKey({ autoIncrement: true }),
  fromProductId:   integer('from_product_id').notNull().references(() => products.id),
  toProductId:     integer('to_product_id').notNull().references(() => products.id),
  fromBranchId:    integer('from_branch_id').notNull().references(() => branches.id),
  toBranchId:      integer('to_branch_id').notNull().references(() => branches.id),
  quantity:        real('quantity').notNull(),
  status:          text('status').notNull().default('completed'),
  notes:           text('notes').default(''),
  createdBy:       integer('created_by').references(() => users.id),
  createdAt:       text('created_at').notNull().default(now),
}, (table) => ({
  stockTransfersFromBranchIdx: index('stock_transfers_from_branch_idx').on(table.fromBranchId, table.createdAt),
  stockTransfersToBranchIdx: index('stock_transfers_to_branch_idx').on(table.toBranchId, table.createdAt),
}))

// ── Expenses ──────────────────────────────────────────────────────────────────
export const expenseCategories = sqliteTable('expense_categories', {
  id:        integer('id').primaryKey({ autoIncrement: true }),
  name:      text('name').notNull().unique(),
  icon:      text('icon').default(''),
  isActive:  integer('is_active', { mode: 'boolean' }).notNull().default(true),
  createdAt: text('created_at').notNull().default(now),
})

export const expenses = sqliteTable('expenses', {
  id:          integer('id').primaryKey({ autoIncrement: true }),
  categoryId:  integer('category_id').references(() => expenseCategories.id),
  description: text('description').notNull(),
  amount:      integer('amount').notNull(),
  paidAt:      text('paid_at').notNull(),
  method:      text('method').notNull().default('cash'),
  reference:   text('reference').default(''),
  branchId:    integer('branch_id').references(() => branches.id),
  createdBy:   integer('created_by').references(() => users.id),
  createdAt:   text('created_at').notNull().default(now),
})

// ── Sale Returns (Credit Notes) ───────────────────────────────────────────────
export const saleReturns = sqliteTable('sale_returns', {
  id:          integer('id').primaryKey({ autoIncrement: true }),
  returnNo:    text('return_no').notNull().unique(),
  invoiceId:   integer('invoice_id').notNull().references(() => saleInvoices.id),
  returnDate:  text('return_date').notNull(),
  reason:      text('reason').default(''),
  // status: pending|processed
  status:      text('status').notNull().default('processed'),
  total:       integer('total').notNull().default(0),   // paisa
  notes:       text('notes').default(''),
  createdBy:   integer('created_by').references(() => users.id),
  createdAt:   text('created_at').notNull().default(now),
})

export const saleReturnItems = sqliteTable('sale_return_items', {
  id:          integer('id').primaryKey({ autoIncrement: true }),
  returnId:    integer('return_id').notNull().references(() => saleReturns.id),
  productId:   integer('product_id').references(() => products.id),
  productName: text('product_name').notNull(),
  sku:         text('sku').notNull(),
  unit:        text('unit').notNull().default('pcs'),
  quantity:    real('quantity').notNull(),
  unitPrice:   integer('unit_price').notNull().default(0),  // paisa
  lineTotal:   integer('line_total').notNull().default(0),  // paisa
})

// ── Quotations (Estimates) ────────────────────────────────────────────────────
export const quotations = sqliteTable('quotations', {
  id:                  integer('id').primaryKey({ autoIncrement: true }),
  quotationNo:         text('quotation_no').notNull().unique(),
  customerId:          integer('customer_id').references(() => customers.id),
  branchId:            integer('branch_id').references(() => branches.id),
  quotationDate:       text('quotation_date').notNull(),
  validUntil:          text('valid_until'),
  // status: draft|sent|accepted|rejected|converted
  status:              text('status').notNull().default('draft'),
  subtotal:            integer('subtotal').notNull().default(0),
  discountType:        text('discount_type').notNull().default('fixed'),
  discountValue:       integer('discount_value').notNull().default(0),
  discountAmount:      integer('discount_amount').notNull().default(0),
  taxAmount:           integer('tax_amount').notNull().default(0),
  total:               integer('total').notNull().default(0),
  notes:               text('notes').default(''),
  convertedToInvoiceId: integer('converted_to_invoice_id').references(() => saleInvoices.id),
  createdBy:           integer('created_by').references(() => users.id),
  deletedAt:           text('deleted_at'),
  version:             integer('version').notNull().default(0),
  createdAt:           text('created_at').notNull().default(now),
  updatedAt:           text('updated_at').notNull().default(now),
})

export const quotationItems = sqliteTable('quotation_items', {
  id:              integer('id').primaryKey({ autoIncrement: true }),
  quotationId:     integer('quotation_id').notNull().references(() => quotations.id),
  productId:       integer('product_id').references(() => products.id),
  productName:     text('product_name').notNull(),
  sku:             text('sku').notNull().default(''),
  unit:            text('unit').notNull().default('pcs'),
  quantity:        real('quantity').notNull(),
  sellingPrice:    integer('selling_price').notNull(),
  discountPercent: real('discount_percent').notNull().default(0),
  discountAmount:  integer('discount_amount').notNull().default(0),
  taxRate:         integer('tax_rate').notNull().default(0),
  taxAmount:       integer('tax_amount').notNull().default(0),
  lineTotal:       integer('line_total').notNull(),
  sortOrder:       integer('sort_order').notNull().default(0),
  serialNumbers:   text('serial_numbers').notNull().default(''),
})

// ── Delivery Challans ─────────────────────────────────────────────────────────
export const deliveryChallans = sqliteTable('delivery_challans', {
  id:              integer('id').primaryKey({ autoIncrement: true }),
  challanNo:       text('challan_no').notNull().unique(),
  invoiceId:       integer('invoice_id').notNull().unique().references(() => saleInvoices.id),
  challanDate:     text('challan_date').notNull(),
  vehicleNo:       text('vehicle_no').default(''),
  driverName:      text('driver_name').default(''),
  deliveryAddress: text('delivery_address').default(''),
  // status: pending|delivered|returned
  status:          text('status').notNull().default('pending'),
  notes:           text('notes').default(''),
  createdBy:       integer('created_by').references(() => users.id),
  createdAt:       text('created_at').notNull().default(now),
  updatedAt:       text('updated_at').notNull().default(now),
})

// ── Audit Log ─────────────────────────────────────────────────────────────────
export const auditLogs = sqliteTable('audit_logs', {
  id:        integer('id').primaryKey({ autoIncrement: true }),
  userId:    integer('user_id').references(() => users.id),
  action:    text('action').notNull(),
  entity:    text('entity').notNull(),
  entityId:  integer('entity_id'),
  oldData:   text('old_data'),  // JSON snapshot
  newData:   text('new_data'),  // JSON snapshot
  ipAddress: text('ip_address').default(''),
  userAgent: text('user_agent').default(''),
  createdAt: text('created_at').notNull().default(now),
})

// ── Recurring Invoices (Premium: 'recurring' feature) ────────────────────────
// Each row defines a schedule; the scheduler creates real sale invoices on nextDueDate.
export const recurringInvoices = sqliteTable('recurring_invoices', {
  id:              integer('id').primaryKey({ autoIncrement: true }),
  customerId:      integer('customer_id').references(() => customers.id),
  // frequency: daily|weekly|monthly|quarterly|yearly
  frequency:       text('frequency').notNull().default('monthly'),
  // templateData: JSON snapshot of invoice items + pricing
  templateData:    text('template_data').notNull(),  // JSON
  nextDueDate:     text('next_due_date').notNull(),   // YYYY-MM-DD
  endDate:         text('end_date'),                  // YYYY-MM-DD, null = no end
  isActive:        integer('is_active', { mode: 'boolean' }).notNull().default(true),
  lastGeneratedAt: text('last_generated_at'),
  createdBy:       integer('created_by').references(() => users.id),
  createdAt:       text('created_at').notNull().default(now),
  updatedAt:       text('updated_at').notNull().default(now),
})

// ── User ↔ Branch assignments (multi-branch managers) ─────────────────────────
// A user with rows here may act in that SET of branches. Users with no rows
// fall back to users.branchId (single branch) or all branches when that's null.
export const userBranches = sqliteTable('user_branches', {
  id:       integer('id').primaryKey({ autoIncrement: true }),
  userId:   integer('user_id').notNull().references(() => users.id),
  branchId: integer('branch_id').notNull().references(() => branches.id),
}, (table) => ({
  userBranchesUnique: uniqueIndex('user_branches_user_branch_unique').on(table.userId, table.branchId),
  userBranchesUserIdx: index('user_branches_user_idx').on(table.userId),
}))

// ── Attachments (bill images / receipts on records) ───────────────────────────
export const attachments = sqliteTable('attachments', {
  id:        integer('id').primaryKey({ autoIncrement: true }),
  // entity: purchase_invoice | expense | sale_invoice
  entity:    text('entity').notNull(),
  entityId:  integer('entity_id').notNull(),
  filename:  text('filename').notNull(),
  mimeType:  text('mime_type').notNull(),
  size:      integer('size').notNull().default(0),   // bytes
  data:      blob('data').notNull(),                 // raw file bytes
  createdBy: integer('created_by').references(() => users.id),
  createdAt: text('created_at').notNull().default(now),
}, (table) => ({
  attachmentsEntityIdx: index('attachments_entity_idx').on(table.entity, table.entityId),
}))

// ── Cash Sessions (POS day-close / Z-report) ──────────────────────────────────
// One open session per branch scope. Expected cash is computed at close time
// from cash payments/expenses recorded while the session was open.
export const cashSessions = sqliteTable('cash_sessions', {
  id:            integer('id').primaryKey({ autoIncrement: true }),
  branchId:      integer('branch_id').references(() => branches.id), // null = all-branch scope
  status:        text('status').notNull().default('open'), // open|closed
  openingFloat:  integer('opening_float').notNull().default(0),   // paisa
  cashSales:     integer('cash_sales').notNull().default(0),      // filled at close
  cashPurchases: integer('cash_purchases').notNull().default(0),
  cashExpenses:  integer('cash_expenses').notNull().default(0),
  expectedCash:  integer('expected_cash').notNull().default(0),
  countedCash:   integer('counted_cash').notNull().default(0),
  variance:      integer('variance').notNull().default(0),        // counted − expected
  notes:         text('notes').default(''),
  openedBy:      integer('opened_by').references(() => users.id),
  openedAt:      text('opened_at').notNull().default(now),
  closedBy:      integer('closed_by').references(() => users.id),
  closedAt:      text('closed_at'),
}, (table) => ({
  cashSessionsBranchStatusIdx: index('cash_sessions_branch_status_idx').on(table.branchId, table.status),
}))

// ── Type exports ──────────────────────────────────────────────────────────────
export type Branch             = typeof branches.$inferSelect
export type User               = typeof users.$inferSelect
export type Settings           = typeof settings.$inferSelect
export type Category           = typeof categories.$inferSelect
export type Product            = typeof products.$inferSelect
export type ProductStock       = typeof productStocks.$inferSelect
export type Supplier           = typeof suppliers.$inferSelect
export type Customer           = typeof customers.$inferSelect
export type PurchaseInvoice    = typeof purchaseInvoices.$inferSelect
export type PurchaseInvoiceItem = typeof purchaseInvoiceItems.$inferSelect
export type SaleInvoice        = typeof saleInvoices.$inferSelect
export type SaleInvoiceItem    = typeof saleInvoiceItems.$inferSelect
export type Quotation          = typeof quotations.$inferSelect
export type QuotationItem      = typeof quotationItems.$inferSelect
export type DeliveryChallan    = typeof deliveryChallans.$inferSelect
export type SaleReturn         = typeof saleReturns.$inferSelect
export type SaleReturnItem     = typeof saleReturnItems.$inferSelect
export type Payment            = typeof payments.$inferSelect
export type AccountingEntry    = typeof accountingEntries.$inferSelect
export type InventoryTransaction = typeof inventoryTransactions.$inferSelect
export type StockTransfer = typeof stockTransfers.$inferSelect
export type Expense            = typeof expenses.$inferSelect
export type AuditLog           = typeof auditLogs.$inferSelect
export type RecurringInvoice   = typeof recurringInvoices.$inferSelect
export type CashSession        = typeof cashSessions.$inferSelect
export type UserBranch         = typeof userBranches.$inferSelect
export type Attachment         = typeof attachments.$inferSelect

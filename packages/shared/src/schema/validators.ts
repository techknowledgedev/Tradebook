/**
 * Zod validators — inputs for all tRPC procedures.
 * These are the single source of truth for data shapes across all platforms.
 */
import { z } from 'zod'

// ── Pagination ─────────────────────────────────────────────────────────────
export const paginationSchema = z.object({
  page:    z.number().int().min(1).default(1),
  perPage: z.number().int().min(1).max(500).default(25),
  search:  z.string().trim().default(''),
  sortBy:  z.string().default('createdAt'),
  sortDir: z.enum(['asc', 'desc']).default('desc'),
})
export type PaginationInput = z.infer<typeof paginationSchema>

// ── Auth ──────────────────────────────────────────────────────────────────
export const loginSchema = z.object({
  username: z.string().trim().min(1).max(50),
  password: z.string().min(1).max(100),
})

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1),
  newPassword:     z.string().min(8).max(100),
})

// ── Settings ──────────────────────────────────────────────────────────────
export const updateSettingsSchema = z.object({
  businessName:        z.string().max(100).optional(),
  businessAddress:     z.string().max(500).optional(),
  businessPhone:       z.string().max(50).optional(),
  businessEmail:       z.string().email().max(100).or(z.literal('')).optional(),
  businessTaxId:       z.string().max(50).optional(),
  businessLogoBase64:  z.string().optional(),  // data URL e.g. "data:image/png;base64,..."
  currencyCode:        z.string().length(3).optional(),
  currencySymbol:      z.string().max(10).optional(),
  taxLabel:            z.string().max(20).optional(),
  defaultTaxRate:      z.number().int().min(0).max(100_00).optional(), // basis pts
  invoicePrefix:       z.string().max(10).optional(),
  purchasePrefix:      z.string().max(10).optional(),
  invoiceTerms:        z.string().max(500).optional(),
  lowStockThreshold:   z.number().int().min(0).optional(),
  theme:               z.enum(['light', 'dark', 'system']).optional(),
  language:            z.enum(['en', 'hi', 'ur', 'ar']).optional(),
  autoBackupEnabled:   z.boolean().optional(),
  autoBackupInterval:  z.number().int().min(1).max(365).optional(),
  posMode:             z.boolean().optional(),
  // Bank details
  bankName:            z.string().max(100).optional(),
  bankAccountNumber:   z.string().max(50).optional(),
  bankIfscCode:        z.string().max(20).optional(),
  bankBranch:          z.string().max(100).optional(),
  // Udyam / MSME registration number
  udyamNumber:         z.string().max(50).optional(),
  // SMS gateway configuration
  smsApiKey:           z.string().max(200).optional(),
  smsSenderId:         z.string().max(20).optional(),
  smsTemplate:         z.string().max(500).optional(),
  // WhatsApp delivery configuration
  whatsappMode:          z.enum(['manual', 'cloud_api']).optional(),
  whatsappPhoneNumberId: z.string().max(100).optional(),
  whatsappAccessToken:   z.string().max(500).optional(),
  // Invoice template customisation
  invoiceTemplate:     z.enum(['classic', 'modern', 'minimal', 'compact', 'elegant', 'custom']).optional(),
  invoiceAccentColor:  z.string().regex(/^#[0-9a-f]{6}$/i).optional(),
  invoiceFont:         z.enum(['helvetica', 'courier', 'times']).optional(),
  // Custom invoice layout — JSON string of InvoiceLayoutConfig; '' resets to template default
  invoiceLayout:       z.string().max(2000).refine(
    (v) => { if (v === '') return true; try { const p = JSON.parse(v); return typeof p === 'object' && p !== null && !Array.isArray(p) } catch { return false } },
    { message: 'invoiceLayout must be a JSON object or empty string' },
  ).optional(),
  // Google Drive cloud backup
  googleClientId:      z.string().max(300).optional(),
  // UPI payment QR code
  upiId:               z.string().max(100).optional(),
  // Custom invoice footer message
  invoiceFooter:       z.string().max(200).optional(),
})

// ── Categories ────────────────────────────────────────────────────────────
export const createCategorySchema = z.object({
  name:        z.string().min(1).max(100),
  description: z.string().max(500).default(''),
  color:       z.string().regex(/^#[0-9a-f]{6}$/i).default('#6366f1'),
  sortOrder:   z.number().int().min(0).default(0),
})
export const updateCategorySchema = createCategorySchema.partial().extend({ id: z.number().int().positive() })

// ── Products ─────────────────────────────────────────────────────────────
export const createProductSchema = z.object({
  sku:            z.string().min(1).max(50),
  barcode:        z.string().max(100).optional(),
  name:           z.string().trim().min(1).max(200),
  nameUrdu:       z.string().max(200).default(''),
  description:    z.string().max(1000).default(''),
  categoryId:     z.number().int().positive().optional(),
  branchId:       z.number().int().positive().optional(),
  unit:           z.string().min(1).max(20).default('pcs'),
  costPrice:      z.number().int().min(0),           // paisa
  sellingPrice:   z.number().int().min(0),           // paisa
  wholesalePrice: z.number().int().min(0).default(0),
  mrp:            z.number().int().min(0).default(0),
  taxRate:        z.number().int().min(0).max(100_00).optional(),
  quantity:       z.number().min(0).default(0),
  minStock:       z.number().min(0).default(0),
  maxStock:       z.number().min(0).optional(),
  location:       z.string().max(100).default(''),
  hsnCode:        z.string().max(20).default(''),
})
export const updateProductSchema = createProductSchema.partial().extend({ id: z.number().int().positive() })

// ── Suppliers ─────────────────────────────────────────────────────────────
export const createSupplierSchema = z.object({
  name:           z.string().trim().min(1).max(100),
  companyName:    z.string().max(100).default(''),
  phone:          z.string().max(30).default(''),
  phone2:         z.string().max(30).default(''),
  email:          z.string().email().max(100).or(z.literal('')).default(''),
  address:        z.string().max(500).default(''),
  city:           z.string().max(100).default(''),
  taxId:          z.string().max(50).default(''),
  creditLimit:    z.number().int().min(0).default(0),
  creditDays:     z.number().int().min(0).default(0),
  openingBalance: z.number().int().default(0),
  notes:          z.string().max(1000).default(''),
  // Bank details
  bankName:          z.string().max(100).default(''),
  bankAccountNumber: z.string().max(50).default(''),
  bankIfscCode:      z.string().max(20).default(''),
  bankBranch:        z.string().max(100).default(''),
  branchId:          z.number().int().positive().optional(),
})
export const updateSupplierSchema = createSupplierSchema.partial().extend({ id: z.number().int().positive() })

// ── Customers ─────────────────────────────────────────────────────────────
export const createCustomerSchema = z.object({
  name:           z.string().trim().min(1).max(100),
  companyName:    z.string().max(100).default(''),
  phone:          z.string().max(30).default(''),
  phone2:         z.string().max(30).default(''),
  email:          z.string().email().max(100).or(z.literal('')).default(''),
  address:        z.string().max(500).default(''),
  city:           z.string().max(100).default(''),
  taxId:          z.string().max(50).default(''),
  panNumber:      z.string().max(20).default(''),
  customerType:   z.enum(['retail', 'wholesale', 'vip']).default('retail'),
  creditLimit:    z.number().int().min(0).default(0),
  creditDays:     z.number().int().min(0).default(0),
  openingBalance: z.number().int().default(0),
  reminderOptOut: z.boolean().default(false),
  notes:          z.string().max(1000).default(''),
  // Bank details
  bankName:          z.string().max(100).default(''),
  bankAccountNumber: z.string().max(50).default(''),
  bankIfscCode:      z.string().max(20).default(''),
  bankBranch:        z.string().max(100).default(''),
  branchId:          z.number().int().positive().optional(),
})
export const updateCustomerSchema = createCustomerSchema.partial().extend({ id: z.number().int().positive() })

// ── Invoice line item (shared between purchase + sale) ────────────────────
export const invoiceLineItemSchema = z.object({
  productId:       z.number().int().positive().optional(),
  productName:     z.string().min(1).max(200),
  sku:             z.string().min(1).max(50),
  unit:            z.string().min(1).max(20).default('pcs'),
  quantity:        z.number().positive(),
  costPrice:       z.number().int().min(0).optional(),   // for purchase
  sellingPrice:    z.number().int().min(0).optional(),   // for sale
  discountPercent: z.number().min(0).max(100).default(0),
  discountAmount:  z.number().int().min(0).default(0),
  taxRate:         z.number().int().min(0).max(100_00).default(0),
  sortOrder:       z.number().int().min(0).default(0),
  hsnCode:         z.string().max(20).default(''),
  serialNumbers:   z.string().max(1000).default(''),
})

// ── Purchase Invoices ─────────────────────────────────────────────────────
export const createPurchaseInvoiceSchema = z.object({
  supplierId:     z.number().int().positive().optional(),
  branchId:       z.number().int().positive().optional(),
  supplierRef:    z.string().max(100).default(''),
  invoiceDate:    z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  dueDate:        z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  discountType:   z.enum(['fixed', 'percent']).default('fixed'),
  discountValue:  z.number().int().min(0).default(0),
  shippingCost:   z.number().int().min(0).default(0),
  notes:          z.string().max(1000).default(''),
  items:          z.array(invoiceLineItemSchema).min(1),
  amountPaid:     z.number().int().min(0).default(0),
  // restrict to known payment methods instead of accepting arbitrary strings
  paymentMethod:  z.enum(['cash', 'card', 'bank_transfer', 'cheque', 'credit_note']).default('cash'),
  // Multi-currency (amounts stored in base INR paise; currency/rate for display)
  currency:       z.string().length(3).default('INR'),
  exchangeRate:   z.number().positive().default(1),
})
export const updatePurchaseInvoiceSchema = createPurchaseInvoiceSchema.partial().extend({ id: z.number().int().positive() })

// ── Sale Invoices ─────────────────────────────────────────────────────────
export const createSaleInvoiceSchema = z.object({
  customerId:     z.number().int().positive().optional(),
  branchId:       z.number().int().positive().optional(),
  invoiceDate:    z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  dueDate:        z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  invoiceType:    z.enum(['retail', 'wholesale', 'pos']).default('retail'),
  discountType:   z.enum(['fixed', 'percent']).default('fixed'),
  discountValue:  z.number().int().min(0).default(0),
  notes:          z.string().max(1000).default(''),
  poReference:    z.string().max(100).default(''),
  items:          z.array(invoiceLineItemSchema).min(1),
  amountPaid:     z.number().int().min(0).default(0),
  // restrict to known payment methods instead of accepting arbitrary strings
  paymentMethod:  z.enum(['cash', 'card', 'bank_transfer', 'cheque', 'credit_note']).default('cash'),
  cashReceived:   z.number().int().min(0).default(0),
  salesPersonId:  z.number().int().positive().optional(),
  // Multi-currency (amounts stored in base INR paise; currency/rate for display)
  currency:       z.string().length(3).default('INR'),
  exchangeRate:   z.number().positive().default(1),
})
export const updateSaleInvoiceSchema = createSaleInvoiceSchema.partial().extend({ id: z.number().int().positive() })

// ── Payments ──────────────────────────────────────────────────────────────
export const createPaymentSchema = z.object({
  referenceType: z.enum(['sale', 'purchase']),
  referenceId:   z.number().int().positive(),
  amount:        z.number().int().positive(),
  method:        z.enum(['cash', 'card', 'bank_transfer', 'cheque', 'credit_note']).default('cash'),
  reference:     z.string().max(100).default(''),
  paidAt:        z.string().regex(/^\d{4}-\d{2}-\d{2}/),
  notes:         z.string().max(500).default(''),
})

// ── Inventory Adjustment ──────────────────────────────────────────────────
export const inventoryAdjustmentSchema = z.object({
  productId: z.number().int().positive(),
  type:      z.enum(['adjustment_in', 'adjustment_out']),
  // cap quantity to prevent absurdly large adjustments
  quantity:  z.number().positive().max(1_000_000),
  notes:     z.string().max(500).default(''),
})

// ── Expenses ──────────────────────────────────────────────────────────────
export const createExpenseCategorySchema = z.object({
  name: z.string().min(1).max(100),
  icon: z.string().max(50).default(''),
})

export const createExpenseSchema = z.object({
  categoryId:  z.number().int().positive().optional(),
  description: z.string().min(1).max(200),
  amount:      z.number().int().positive(),
  paidAt:      z.string().regex(/^\d{4}-\d{2}-\d{2}/),
  method:      z.enum(['cash', 'card', 'bank_transfer', 'cheque']).default('cash'),
  reference:   z.string().max(100).default(''),
  branchId:    z.number().int().positive().optional(), // honoured only for all-branch users
})

// ── Users (admin) ─────────────────────────────────────────────────────────
export const createUserSchema = z.object({
  username:    z.string().min(3).max(50).regex(/^[a-z0-9_]+$/),
  password:    z.string().min(8).max(100),
  displayName: z.string().min(1).max(100),
  role:        z.enum(['owner', 'admin', 'cashier', 'viewer']),
  branchId:    z.number().int().positive().optional(),
  // Multi-branch managers: full set of branches the user may work in.
  // [] / omitted = unrestricted (or single-branch via branchId above).
  branchIds:   z.array(z.number().int().positive()).max(50).optional(),
})
export const updateUserSchema = createUserSchema.omit({ password: true }).partial().extend({ id: z.number().int().positive() })

// ── Reports ───────────────────────────────────────────────────────────────
export const reportDateRangeSchema = z.object({
  from:     z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  to:       z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  branchId: z.number().int().positive().optional(),
})

// ── Sale Returns ──────────────────────────────────────────────────────────
export const createSaleReturnSchema = z.object({
  invoiceId:  z.number().int().positive(),
  returnDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  reason:     z.string().max(500).default(''),
  notes:      z.string().max(1000).default(''),
  items: z.array(z.object({
    productId:   z.number().int().positive().optional(),
    productName: z.string().min(1).max(200),
    sku:         z.string().min(1).max(50),
    unit:        z.string().min(1).max(20).default('pcs'),
    quantity:    z.number().positive(),
    unitPrice:   z.number().int().min(0),  // paisa
  })).min(1),
})

// ── Quotations ────────────────────────────────────────────────────────────
export const quotationLineItemSchema = z.object({
  productId:       z.number().int().positive().optional(),
  productName:     z.string().min(1).max(200),
  sku:             z.string().max(50).default(''),
  unit:            z.string().min(1).max(20).default('pcs'),
  quantity:        z.number().positive(),
  sellingPrice:    z.number().int().min(0),   // paisa
  discountAmount:  z.number().int().min(0).default(0),
  discountPercent: z.number().min(0).max(100).default(0),
  taxRate:         z.number().int().min(0).max(100_00).default(0),
  sortOrder:       z.number().int().min(0).default(0),
  serialNumbers:   z.string().max(1000).default(''),
})

export const createQuotationSchema = z.object({
  customerId:    z.number().int().positive().optional(),
  quotationDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  validUntil:    z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  discountType:  z.enum(['fixed', 'percent']).default('fixed'),
  discountValue: z.number().int().min(0).default(0),
  notes:         z.string().max(1000).default(''),
  items:         z.array(quotationLineItemSchema).min(1),
})
export const updateQuotationSchema = createQuotationSchema.partial().extend({ id: z.number().int().positive() })

// ── Delivery Challans ─────────────────────────────────────────────────────
export const createChallanSchema = z.object({
  invoiceId:       z.number().int().positive(),
  challanDate:     z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  vehicleNo:       z.string().max(30).default(''),
  driverName:      z.string().max(100).default(''),
  deliveryAddress: z.string().max(500).default(''),
  notes:           z.string().max(500).default(''),
})

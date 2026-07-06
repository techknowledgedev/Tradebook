import { router } from './init'
import { authRouter }             from './routers/auth'
import { settingsRouter }         from './routers/settings'
import { categoriesRouter }       from './routers/categories'
import { productsRouter }         from './routers/products'
import { suppliersRouter }        from './routers/suppliers'
import { customersRouter }        from './routers/customers'
import { purchaseInvoicesRouter } from './routers/purchase-invoices'
import { saleInvoicesRouter }     from './routers/sale-invoices'
import { saleReturnsRouter }      from './routers/sale-returns'
import { inventoryRouter }        from './routers/inventory'
import { reportsRouter }          from './routers/reports'
import { expensesRouter }         from './routers/expenses'
import { usersRouter }            from './routers/users'
import { backupRouter }           from './routers/backup'
import { paymentsRouter }         from './routers/payments'
import { branchesRouter }         from './routers/branches'
import { auditLogsRouter }        from './routers/audit-logs'
import { quotationsRouter }       from './routers/quotations'
import { deliveryChallansRouter } from './routers/delivery-challans'
import { recurringRouter }        from './routers/recurring'
import { stockTransfersRouter }   from './routers/stock-transfers'
import { accountingRouter }       from './routers/accounting'
import { cashSessionsRouter }     from './routers/cash-sessions'
import { remindersRouter }        from './routers/reminders'
import { attachmentsRouter }      from './routers/attachments'

export const appRouter = router({
  auth:             authRouter,
  settings:         settingsRouter,
  categories:       categoriesRouter,
  products:         productsRouter,
  suppliers:        suppliersRouter,
  customers:        customersRouter,
  purchaseInvoices: purchaseInvoicesRouter,
  saleInvoices:     saleInvoicesRouter,
  saleReturns:      saleReturnsRouter,
  payments:         paymentsRouter,
  inventory:        inventoryRouter,
  reports:          reportsRouter,
  expenses:         expensesRouter,
  users:            usersRouter,
  backup:           backupRouter,
  branches:         branchesRouter,
  auditLogs:        auditLogsRouter,
  quotations:       quotationsRouter,
  deliveryChallans: deliveryChallansRouter,
  recurring:        recurringRouter,
  stockTransfers:   stockTransfersRouter,
  accounting:       accountingRouter,
  cashSessions:     cashSessionsRouter,
  reminders:        remindersRouter,
  attachments:      attachmentsRouter,
})

export type AppRouter = typeof appRouter

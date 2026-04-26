import { app, Menu, MenuItem, shell, type BrowserWindow } from 'electron'

export function createMenu(getWindow: () => BrowserWindow | undefined): void {
  const isMac = process.platform === 'darwin'

  const template: (Electron.MenuItemConstructorOptions | MenuItem)[] = [
    ...(isMac ? [{ role: 'appMenu' as const }] : []),
    {
      label: 'File',
      submenu: [
        {
          label:       'New Sale Invoice',
          accelerator: 'CmdOrCtrl+N',
          click:       () => navigate(getWindow(), '/sales/new'),
        },
        { type: 'separator' },
        {
          label:       'Settings',
          accelerator: 'CmdOrCtrl+,',
          click:       () => navigate(getWindow(), '/settings'),
        },
        { type: 'separator' },
        isMac ? { role: 'close' as const } : { role: 'quit' as const },
      ],
    },
    {
      label: 'View',
      submenu: [
        { role: 'reload' as const },
        { role: 'forceReload' as const },
        { type: 'separator' },
        { role: 'resetZoom' as const },
        { role: 'zoomIn' as const },
        { role: 'zoomOut' as const },
        { type: 'separator' },
        { role: 'togglefullscreen' as const },
        ...(process.env.NODE_ENV === 'development'
          ? [{ role: 'toggleDevTools' as const }]
          : []),
      ],
    },
    {
      label: 'Navigate',
      submenu: [
        { label: 'Dashboard',  accelerator: 'CmdOrCtrl+1', click: () => navigate(getWindow(), '/') },
        { label: 'Sales',      accelerator: 'CmdOrCtrl+2', click: () => navigate(getWindow(), '/sales') },
        { label: 'Purchases',  accelerator: 'CmdOrCtrl+3', click: () => navigate(getWindow(), '/purchases') },
        { label: 'Products',   accelerator: 'CmdOrCtrl+4', click: () => navigate(getWindow(), '/products') },
        { label: 'Customers',  accelerator: 'CmdOrCtrl+5', click: () => navigate(getWindow(), '/customers') },
        { label: 'Suppliers',  accelerator: 'CmdOrCtrl+6', click: () => navigate(getWindow(), '/suppliers') },
        { label: 'Reports',    accelerator: 'CmdOrCtrl+7', click: () => navigate(getWindow(), '/reports') },
      ],
    },
    {
      role: 'help',
      submenu: [
        {
          label: 'Documentation',
          click: () => shell.openExternal('https://github.com/tradebook/tradebook'),
        },
        { label: `Version ${app.getVersion()}`, enabled: false },
      ],
    },
  ]

  Menu.setApplicationMenu(Menu.buildFromTemplate(template))
}

function navigate(window: BrowserWindow | undefined, path: string): void {
  window?.webContents.send('menu-navigate', path)
}

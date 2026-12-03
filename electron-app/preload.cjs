const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
  isDesktop: true,
  platform: process.platform,

  // Desktop Runtime & GitHub Auto-Update
  getDesktopInfo: () => ipcRenderer.invoke('desktop:get-info'),
  setDesktopRuntimePrefs: (prefs) => ipcRenderer.invoke('desktop:set-prefs', prefs),
  checkForUpdates: () => ipcRenderer.invoke('desktop:check-updates'),
  installUpdate: () => ipcRenderer.invoke('desktop:install-update'),
  onUpdateEvent: (callback) => {
    if (typeof callback !== 'function') return () => {};
    const handler = (_event, data) => callback(data);
    ipcRenderer.on('desktop:update-event', handler);
    return () => ipcRenderer.removeListener('desktop:update-event', handler);
  },

  // Dual Silent Printers (Thermal 80mm/58mm vs Barcode Label)
  getPrinters: () => ipcRenderer.invoke('printer:get-list'),
  printThermal: (payload) => ipcRenderer.invoke('printer:print-thermal', payload),
  printBarcode: (payload) => ipcRenderer.invoke('printer:print-barcode', payload),
  print: (payload) =>
    payload && payload.printerType === 'barcode_label'
      ? ipcRenderer.invoke('printer:print-barcode', payload)
      : ipcRenderer.invoke('printer:print-thermal', payload),

  // Desktop Background WhatsApp QR Linked Session (PNG Send)
  whatsappStartQr: (shopId) => ipcRenderer.invoke('whatsapp:start-qr', { shopId }),
  whatsappGetStatus: (shopId) => ipcRenderer.invoke('whatsapp:get-status', { shopId }),
  whatsappDisconnect: (shopId) => ipcRenderer.invoke('whatsapp:disconnect', { shopId }),
  whatsappSendPng: (payload) => ipcRenderer.invoke('whatsapp:send-png', payload),
  onWhatsappEvent: (callback) => {
    if (typeof callback !== 'function') return () => {};
    const handler = (_event, data) => callback(data);
    ipcRenderer.on('whatsapp:event', handler);
    return () => ipcRenderer.removeListener('whatsapp:event', handler);
  },

  // Desktop Background Shop SMTP Email (PDF Attachment)
  emailGetConfig: (shopId) => ipcRenderer.invoke('email:get-config', { shopId }),
  emailSaveConfig: (payload) => ipcRenderer.invoke('email:save-config', payload),
  emailTestConnection: (payload) => ipcRenderer.invoke('email:test-connection', payload),
  emailSendPdf: (payload) => ipcRenderer.invoke('email:send-pdf', payload),
});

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

  // Multi-Device Silent Printers (Thermal 80mm, Barcode Label, Standard A4)
  getPrinters: () => ipcRenderer.invoke('printer:get-list'),
  printThermal: (payload) => ipcRenderer.invoke('printer:print-thermal', payload),
  printBarcode: (payload) => ipcRenderer.invoke('printer:print-barcode', payload),
  printA4: (payload) => ipcRenderer.invoke('printer:print-a4', payload),
  print: (payload) =>
    payload && payload.printerType === 'barcode_label'
      ? ipcRenderer.invoke('printer:print-barcode', payload)
      : payload && payload.printerType === 'a4_invoice'
      ? ipcRenderer.invoke('printer:print-a4', payload)
      : ipcRenderer.invoke('printer:print-thermal', payload),

  // Desktop Background WhatsApp QR Linked Session (PNG Send)
  whatsappStartQr: (shopId) => ipcRenderer.invoke('whatsapp:start-qr', { shopId }),
  whatsappGetStatus: (shopId) => ipcRenderer.invoke('whatsapp:get-status', { shopId }),
  whatsappDisconnect: (shopId) => ipcRenderer.invoke('whatsapp:disconnect', { shopId }),
  whatsappSendPng: (payload) => ipcRenderer.invoke('whatsapp:send-png', payload),
  whatsappSendPdf: (payload) => ipcRenderer.invoke('whatsapp:send-pdf', payload),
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

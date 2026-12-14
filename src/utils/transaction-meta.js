// Etiquetas y colores compartidos de los movimientos.
const MOVIMIENTO_META = {
  deposit: {
    label: 'Depósito',
    category: 'Ingreso',
    symbol: '↓',
    sign: '+',
    iconClass: 'bg-green-50 text-green-700',
    badgeClass: 'status-badge-active',
    dotClass: 'bg-bdb-verde',
    amountClass: 'text-green-700',
  },
  transfer_in: {
    label: 'Transferencia recibida',
    category: 'Ingreso',
    symbol: '↓',
    sign: '+',
    iconClass: 'bg-green-50 text-green-700',
    badgeClass: 'status-badge-active',
    dotClass: 'bg-bdb-verde',
    amountClass: 'text-green-700',
  },
  withdrawal: {
    label: 'Retiro',
    category: 'Egreso',
    symbol: '↑',
    sign: '-',
    iconClass: 'bg-orange-50 text-bdb-naranja',
    badgeClass: 'status-badge-warning',
    dotClass: 'bg-bdb-naranja',
    amountClass: 'text-red-700',
  },
  transfer_out: {
    label: 'Transferencia enviada',
    category: 'Egreso',
    symbol: '↑',
    sign: '-',
    iconClass: 'bg-orange-50 text-bdb-naranja',
    badgeClass: 'status-badge-warning',
    dotClass: 'bg-bdb-naranja',
    amountClass: 'text-red-700',
  },
};

export function obtenerMetaMovimiento(type) {
  return (
    MOVIMIENTO_META[type] || {
      label: 'Movimiento',
      category: 'Movimiento',
      symbol: '•',
      sign: '',
      iconClass: 'bg-slate-100 text-slate-600',
      badgeClass: 'status-badge-neutral',
      dotClass: 'bg-slate-400',
      amountClass: 'text-bdb-negro',
    }
  );
}


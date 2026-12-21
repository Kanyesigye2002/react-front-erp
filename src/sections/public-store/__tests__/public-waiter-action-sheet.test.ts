import { it, expect, describe } from 'vitest';

import {
  getWaiterSheetState,
  getWaiterButtonState,
} from '../public-waiter-action-sheet';

// ----------------------------------------------------------------------

describe('public-waiter-action-sheet helpers', () => {
  it('retorna botão inativo quando não há alerta pendente', () => {
    const state = getWaiterButtonState(null);
    expect(state.isActive).toBe(false);
    expect(state.kind).toBe('idle');
  });

  it('retorna botão ativo para waiter_call e bloqueia reenvio duplicado no sheet', () => {
    const alert = {
      id: 'a1',
      type: 'waiter_call' as const,
      createdAt: '2026-12-21T12:30:00.000Z',
    };
    const btn = getWaiterButtonState(alert);
    expect(btn.isActive).toBe(true);
    expect(btn.kind).toBe('waiter_call');

    const sheetNoOrders = getWaiterSheetState(alert, false);
    expect(sheetNoOrders.canCallWaiter).toBe(false);
    expect(sheetNoOrders.showCloseBill).toBe(false);

    const sheetWithOrders = getWaiterSheetState(alert, true);
    expect(sheetWithOrders.canCallWaiter).toBe(false);
    expect(sheetWithOrders.showCloseBill).toBe(true);
  });

  it('exibe botão ativo para fechamento de conta e mostra Fechar conta somente se houver pedido', () => {
    const alert = {
      id: 'a2',
      type: 'bill_payment_table' as const,
      createdAt: '2026-12-21T12:40:00.000Z',
    };
    const btn = getWaiterButtonState(alert);
    expect(btn.isActive).toBe(true);
    expect(btn.kind).toBe('bill_requested');

    expect(getWaiterSheetState(null, false).showCloseBill).toBe(false);
    expect(getWaiterSheetState(null, true).showCloseBill).toBe(true);
  });
});

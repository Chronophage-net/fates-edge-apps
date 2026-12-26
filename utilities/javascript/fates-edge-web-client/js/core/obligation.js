/**
 * What a character owes in all: Obligation marked to each Patron (the Patrons
 * ledger) plus what is owed to no listed Patron (`char.obligation`), such as
 * the Obligation of a finished Wonder. Capacity is checked against this total.
 */
import { getState } from './state.js';

export function totalObligation(char, state = getState()) {
    const ledger = state?.patrons?.obligation?.[char?.id] || {};
    return Object.values(ledger).reduce((sum, v) => sum + (Number(v) || 0), 0) + (Number(char?.obligation) || 0);
}

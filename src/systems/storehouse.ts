import { CONFIG } from "../data/config";
import type { GameState } from "../model/GameState";
import type { SaleProcess } from "../model/types";
import { creditGold } from "./economy";
import { strikeVillageWithDragon } from "./world";

function itemDef(itemId: string) {
    return CONFIG.items.find(i => i.id === itemId)!;
}

/** Returns feedback for a usable stack and consumes one copy only when its effect succeeds. */
export function useItem(state: GameState, stackId: string): string | null {
    const stack = state.stacks.find(s => s.id === stackId);
    if (!stack || stack.count < 1) return null;

    let message: string;
    switch (itemDef(stack.itemId).useEffect) {
        case "dragon": {
            const mission = strikeVillageWithDragon(state);
            if (!mission) return "The Dragon needs a village you can raid with at least two defenders.";
            message = `The Dragon struck ${mission.name} and left one defender. Raid the village to claim its rewards.`;
            break;
        }
        default:
            return null;
    }

    stack.count -= 1;
    if (stack.count === 0) state.removeStack(stack.id);
    state.log(message);
    return message;
}

export function fullStackValue(itemId: string, count: number): number {
    return itemDef(itemId).baseValueGold * count;
}

export function instantSaleValue(goldValue: number): number {
    return Math.floor(goldValue * CONFIG.constants.instantSaleFraction);
}

function normalSaleDurationHours(count: number, state: GameState): number {
    const base = CONFIG.constants.saleBaseHours + CONFIG.constants.saleHoursPerCopy * count;
    return base * state.saleEfficiencyMultiplier();
}

export function startNormalSale(state: GameState, stackId: string, now: number): boolean {
    const stack = state.stacks.find(s => s.id === stackId);
    if (!stack) return false;
    const goldValue = fullStackValue(stack.itemId, stack.count);
    const duration = normalSaleDurationHours(stack.count, state);
    state.removeStack(stackId);
    state.processes.push({
        id: state.genId("sale"),
        type: "sale",
        startHour: now,
        endHour: now + duration,
        stackId,
        itemId: stack.itemId,
        count: stack.count,
        goldValue,
    });
    state.log(`Selling a stack of ${stack.count} ${itemDef(stack.itemId).name} — ready in ${duration.toFixed(1)}h.`);
    return true;
}

export function instantSale(state: GameState, stackId: string): boolean {
    const sale = findPendingSale(state, stackId);
    const stack = sale ?? state.stacks.find(s => s.id === stackId);
    if (!stack) return false;
    const payout = instantSaleValue(fullStackValue(stack.itemId, stack.count));
    if (sale) state.processes = state.processes.filter(process => process !== sale);
    else state.removeStack(stackId);
    creditGold(state, payout);
    state.log(`Instantly sold ${stack.count} ${itemDef(stack.itemId).name} for ${payout} gold.`);
    return true;
}

function findPendingSale(state: GameState, stackId: string): SaleProcess | undefined {
    return state.processes.find(
        (process): process is SaleProcess => process.type === "sale" && process.stackId === stackId,
    );
}

export function cancelNormalSale(state: GameState, stackId: string): boolean {
    const sale = findPendingSale(state, stackId);
    if (!sale) return false;
    state.stacks.push({ id: sale.stackId, itemId: sale.itemId, count: sale.count });
    state.processes = state.processes.filter(process => process !== sale);
    state.log(`Sale canceled: returned a stack of ${sale.count} ${itemDef(sale.itemId).name} to storage.`);
    return true;
}

export function completeSale(state: GameState, process: SaleProcess): void {
    creditGold(state, process.goldValue);
    state.log(`Sale complete: received ${process.goldValue} gold for ${process.count} ${itemDef(process.itemId).name}.`);
}

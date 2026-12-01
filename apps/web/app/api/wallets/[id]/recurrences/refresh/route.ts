import { refreshRecurrencesInput } from "@packages/shared/recurrences";
import { refreshRecurrences } from "@/lib/server/recurrences";
import { walletWrite } from "@/lib/server/wallet-route";

/** Fill the default horizon or a requested statement month; existing dates are never duplicated. */
export async function POST(request: Request, ctx: RouteContext<"/api/wallets/[id]/recurrences/refresh">) {
  const { id } = await ctx.params;
  return walletWrite(request, refreshRecurrencesInput, (actor, input) => refreshRecurrences(actor, id, input.mutationId, input.month));
}

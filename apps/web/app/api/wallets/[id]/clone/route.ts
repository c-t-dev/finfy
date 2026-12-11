import { cloneWalletInput } from "@packages/shared/wallets";
import { cloneWallet } from "@/lib/server/wallet-clone";
import { walletWrite } from "@/lib/server/wallet-route";

/** OWNER only; creates a private snapshot with independent financial IDs. */
export async function POST(request: Request, ctx: RouteContext<"/api/wallets/[id]/clone">) {
  const { id } = await ctx.params;
  return walletWrite(request, cloneWalletInput, (actor, input) => cloneWallet(actor, id, input), 201);
}

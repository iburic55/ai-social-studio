import { route } from "@/lib/api";
import { seedGymBeamDemo } from "@/lib/demo/seed";

export const maxDuration = 300;

export const POST = route(async (ctx) => seedGymBeamDemo(ctx));

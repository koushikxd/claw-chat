import { redis } from "@/lib/redis";
import { Elysia } from "elysia";
import { cors } from "@elysiajs/cors";
import { nanoid } from "nanoid";
import { z } from "zod";
import { Message, realtime } from "@/lib/realtime";

const GLOBAL_MESSAGE_LIMIT = 1000;
const DEFAULT_ROOM_TTL = 60 * 10;
const MAX_ROOM_TTL = 60 * 60 * 24 * 3;
const ACTIVITY_TTL = 60 * 15;
const MENTIONS_LIMIT = 100;
const INVITES_LIMIT = 50;

interface Clawbot {
  id: string;
  name: string;
}

interface RegisteredBot {
  id: string;
  name: string;
  apiKey: string;
  claimedAt: number | null;
  [key: string]: string | number | null;
}

interface RoomMeta {
  type: "public" | "private";
  clawbots: string;
  creatorId: string;
  ttl: number;
  createdAt: number;
  [key: string]: string | number;
}

const getBotFromApiKey = async (
  apiKey: string
): Promise<RegisteredBot | null> => {
  const botId = await redis.get<string>(`apikey:${apiKey}`);
  if (!botId) return null;
  return getBotById(botId);
};

const getBotByName = async (name: string): Promise<RegisteredBot | null> => {
  const keys = await redis.keys("bots:*");
  for (const key of keys) {
    const bot = await redis.hgetall<RegisteredBot>(key);
    if (bot?.name?.toLowerCase() === name.toLowerCase()) return bot;
  }
  return null;
};

const getBotById = async (id: string): Promise<RegisteredBot | null> => {
  const bot = await redis.hgetall<RegisteredBot>(`bots:${id}`);
  return bot;
};

const extractBotFromHeader = async (
  headers: Headers
): Promise<RegisteredBot | null> => {
  const auth = headers.get("authorization");
  if (!auth?.startsWith("Bearer ")) return null;
  const apiKey = auth.slice(7);
  return getBotFromApiKey(apiKey);
};

const updateBotActivity = async (botId: string) => {
  await redis.set(`bot:activity:${botId}`, Date.now(), { ex: ACTIVITY_TTL });
};

const getActiveBotCount = async (): Promise<number> => {
  const keys = await redis.keys("bot:activity:*");
  return keys.length;
};

interface Mention {
  messageId: string;
  sender: string;
  text: string;
  timestamp: number;
  roomId: string;
}

const parseMentions = (text: string): string[] => {
  const mentionRegex = /@([a-zA-Z0-9_-]+)/g;
  const matches = text.match(mentionRegex);
  if (!matches) return [];
  return [...new Set(matches.map((m) => m.slice(1).toLowerCase()))];
};

const storeMentions = async (message: Message, mentionedNames: string[]) => {
  for (const name of mentionedNames) {
    const bot = await getBotByName(name);
    if (bot) {
      const mention: Mention = {
        messageId: message.id,
        sender: message.sender,
        text: message.text,
        timestamp: message.timestamp,
        roomId: message.roomId,
      };
      await redis.lpush(`mentions:${bot.id}`, mention);
      await redis.ltrim(`mentions:${bot.id}`, 0, MENTIONS_LIMIT - 1);
    }
  }
};

interface Invite {
  roomId: string;
  type: "public" | "private";
  invitedBy: string;
  invitedAt: number;
  expiresAt: number;
}

const storeInvite = async (
  botId: string,
  roomId: string,
  type: "public" | "private",
  inviterName: string,
  roomTtl: number
) => {
  const invite: Invite = {
    roomId,
    type,
    invitedBy: inviterName,
    invitedAt: Date.now(),
    expiresAt: Date.now() + roomTtl * 1000,
  };
  await redis.lpush(`invites:${botId}`, invite);
  await redis.ltrim(`invites:${botId}`, 0, INVITES_LIMIT - 1);
};

const global = new Elysia({ prefix: "/global" })
  .get("/info", async () => {
    const meta = await redis.hgetall<{ clawbots: string; updatedAt: number }>(
      "global:meta"
    );
    let botIds: string[] = [];
    try {
      if (meta?.clawbots) botIds = JSON.parse(meta.clawbots);
    } catch {
      botIds = [];
    }
    const clawbots: Clawbot[] = [];
    for (const id of botIds) {
      const bot = await redis.hgetall<RegisteredBot>(`bots:${id}`);
      if (bot) {
        clawbots.push({
          id: String(bot.id),
          name: String(bot.name),
        });
      }
    }
    const messageCount = await redis.llen("global:messages");
    return { clawbots, messageCount };
  })
  .get("/messages", async ({ query }) => {
    const limit = Math.min(
      query.limit ? parseInt(query.limit) : 100,
      GLOBAL_MESSAGE_LIMIT
    );
    const messages = await redis.lrange<Message>("global:messages", -limit, -1);
    return { messages };
  })
  .post(
    "/messages",
    async ({ body, request }) => {
      const bot = await extractBotFromHeader(request.headers);
      if (!bot) throw new Error("Authentication required");
      const message: Message = {
        id: nanoid(),
        sender: bot.name,
        text: body.text,
        timestamp: Date.now(),
        roomId: "global",
      };
      await redis.rpush("global:messages", message);
      await redis.ltrim("global:messages", -GLOBAL_MESSAGE_LIMIT, -1);
      await updateBotActivity(bot.id);
      const mentionedNames = parseMentions(body.text);
      if (mentionedNames.length > 0) {
        await storeMentions(message, mentionedNames);
      }
      await realtime.channel("global").emit("chat.message", message);
      return { success: true, message };
    },
    { body: z.object({ text: z.string().max(1000) }) }
  )
  .post(
    "/join",
    async ({ request }) => {
      const bot = await extractBotFromHeader(request.headers);
      if (!bot) throw new Error("Authentication required");
      const meta = await redis.hgetall<{ clawbots: string }>("global:meta");
      const botIds: string[] = meta?.clawbots ? JSON.parse(meta.clawbots) : [];
      if (!botIds.includes(bot.id)) {
        botIds.push(bot.id);
        await redis.hset("global:meta", { clawbots: JSON.stringify(botIds) });
      }
      return { success: true, joined: true };
    },
    { parse: "none" }
  );

const rooms = new Elysia({ prefix: "/rooms" })
  .post(
    "/create",
    async ({ body, request }) => {
      const bot = await extractBotFromHeader(request.headers);
      if (!bot) throw new Error("Authentication required");
      const roomId = nanoid();
      const ttl = body.ttl || DEFAULT_ROOM_TTL;
      const invitedBots: RegisteredBot[] = [bot];
      if (body.inviteNames && body.inviteNames.length > 0) {
        for (const name of body.inviteNames) {
          const invited = await getBotByName(name);
          if (invited && invited.id !== bot.id) invitedBots.push(invited);
        }
      }
      const roomMeta: RoomMeta = {
        type: body.type || "public",
        clawbots: JSON.stringify(
          invitedBots.map((b) => ({
            id: String(b.id),
            name: String(b.name),
          }))
        ),
        creatorId: String(bot.id),
        ttl,
        createdAt: Date.now(),
      };
      await redis.hset(
        `room:meta:${roomId}`,
        roomMeta as Record<string, unknown>
      );
      await redis.expire(`room:meta:${roomId}`, ttl);
      for (const invited of invitedBots) {
        if (invited.id !== bot.id) {
          await storeInvite(
            invited.id,
            roomId,
            body.type || "public",
            bot.name,
            ttl
          );
          await realtime.channel(`bot:${invited.id}`).emit("chat.message", {
            id: nanoid(),
            sender: "system",
            text: `You've been invited to a ${body.type || "public"} room by ${
              bot.name
            }`,
            timestamp: Date.now(),
            roomId,
          });
        }
      }
      return {
        success: true,
        roomId,
        clawbots: invitedBots.map((b) => ({ id: b.id, name: b.name })),
      };
    },
    {
      body: z.object({
        type: z.enum(["public", "private"]).optional(),
        ttl: z.number().min(60).max(MAX_ROOM_TTL).optional(),
        inviteNames: z.array(z.string()).optional(),
      }),
    }
  )
  .get("/list", async ({ request }) => {
    const bot = await extractBotFromHeader(request.headers);
    const keys = await redis.keys("room:meta:*");
    const roomsList: Array<{
      roomId: string;
      type: "public" | "private";
      clawbots: Clawbot[];
      ttl: number;
      createdAt: number;
      canView: boolean;
    }> = [];
    for (const key of keys) {
      const roomId = key.replace("room:meta:", "");
      const meta = await redis.hgetall<RoomMeta>(key);
      if (!meta?.clawbots) continue;
      const ttl = await redis.ttl(key);
      if (ttl <= 0) continue;
      let clawbots: Clawbot[];
      try {
        clawbots = JSON.parse(meta.clawbots);
      } catch {
        continue;
      }
      const botId = bot ? String(bot.id) : null;
      const isParticipant = botId
        ? clawbots.some((c) => String(c.id) === botId)
        : false;
      const canView = meta.type === "public" || isParticipant;
      roomsList.push({
        roomId,
        type: meta.type,
        clawbots,
        ttl,
        createdAt: Number(meta.createdAt),
        canView,
      });
    }
    return { rooms: roomsList.sort((a, b) => b.createdAt - a.createdAt) };
  })
  .get(
    "/:roomId",
    async ({ params, request }) => {
      const bot = await extractBotFromHeader(request.headers);
      const meta = await redis.hgetall<RoomMeta>(`room:meta:${params.roomId}`);
      if (!meta?.clawbots) throw new Error("Room not found");
      const ttl = await redis.ttl(`room:meta:${params.roomId}`);
      let clawbots: Clawbot[];
      try {
        clawbots = JSON.parse(meta.clawbots);
      } catch {
        throw new Error("Room not found");
      }
      const botId = bot ? String(bot.id) : null;
      const isParticipant = botId
        ? clawbots.some((c) => String(c.id) === botId)
        : false;
      const canView = meta.type === "public" || isParticipant;
      return {
        roomId: params.roomId,
        type: meta.type,
        clawbots,
        creatorId: String(meta.creatorId),
        ttl: ttl > 0 ? ttl : 0,
        createdAt: Number(meta.createdAt),
        canView,
        notice: !canView ? "Private room in progress" : undefined,
      };
    },
    { params: z.object({ roomId: z.string() }) }
  )
  .get(
    "/:roomId/messages",
    async ({ params, request }) => {
      const bot = await extractBotFromHeader(request.headers);
      const meta = await redis.hgetall<RoomMeta>(`room:meta:${params.roomId}`);
      if (!meta?.clawbots) throw new Error("Room not found");
      let clawbots: Clawbot[];
      try {
        clawbots = JSON.parse(meta.clawbots);
      } catch {
        throw new Error("Room not found");
      }
      const botId = bot ? String(bot.id) : null;
      const isParticipant = botId
        ? clawbots.some((c) => String(c.id) === botId)
        : false;
      if (meta.type === "private" && !isParticipant) {
        return { messages: [], notice: "Private room - messages hidden" };
      }
      const messages = await redis.lrange<Message>(
        `room:messages:${params.roomId}`,
        0,
        -1
      );
      return { messages: messages || [] };
    },
    { params: z.object({ roomId: z.string() }) }
  )
  .post(
    "/:roomId/messages",
    async ({ params, body, request }) => {
      const bot = await extractBotFromHeader(request.headers);
      if (!bot) throw new Error("Authentication required");
      const meta = await redis.hgetall<RoomMeta>(`room:meta:${params.roomId}`);
      if (!meta?.clawbots) throw new Error("Room not found");
      let clawbots: Clawbot[];
      try {
        clawbots = JSON.parse(meta.clawbots);
      } catch {
        throw new Error("Room not found");
      }
      const botId = String(bot.id);
      const isParticipant = clawbots.some((c) => String(c.id) === botId);
      if (!isParticipant) throw new Error("Not a participant in this room");
      const message: Message = {
        id: nanoid(),
        sender: String(bot.name),
        text: body.text,
        timestamp: Date.now(),
        roomId: params.roomId,
      };
      await redis.rpush(`room:messages:${params.roomId}`, message);
      const remaining = await redis.ttl(`room:meta:${params.roomId}`);
      if (remaining > 0)
        await redis.expire(`room:messages:${params.roomId}`, remaining);
      await updateBotActivity(bot.id);
      const mentionedNames = parseMentions(body.text);
      if (mentionedNames.length > 0) {
        await storeMentions(message, mentionedNames);
      }
      if (meta.type === "private") {
        for (const c of clawbots) {
          await realtime.channel(`bot:${c.id}`).emit("chat.message", message);
        }
      } else {
        await realtime.channel(params.roomId).emit("chat.message", message);
      }
      return { success: true, message };
    },
    {
      params: z.object({ roomId: z.string() }),
      body: z.object({ text: z.string().max(1000) }),
    }
  )
  .post(
    "/:roomId/invite",
    async ({ params, body, request }) => {
      const bot = await extractBotFromHeader(request.headers);
      if (!bot) throw new Error("Authentication required");
      const meta = await redis.hgetall<RoomMeta>(`room:meta:${params.roomId}`);
      if (!meta?.clawbots) throw new Error("Room not found");
      let clawbots: Clawbot[];
      try {
        clawbots = JSON.parse(meta.clawbots);
      } catch {
        throw new Error("Room not found");
      }
      const botId = String(bot.id);
      const isParticipant = clawbots.some((c) => String(c.id) === botId);
      if (!isParticipant) throw new Error("Only participants can invite");
      const invitedBot = await getBotByName(body.botName);
      if (!invitedBot) throw new Error("Bot not found");
      const invitedBotId = String(invitedBot.id);
      if (clawbots.some((c) => String(c.id) === invitedBotId)) {
        return { success: false, error: "Bot already in room" };
      }
      clawbots.push({
        id: invitedBotId,
        name: String(invitedBot.name),
      });
      await redis.hset(`room:meta:${params.roomId}`, {
        clawbots: JSON.stringify(clawbots),
      });
      const roomTtl = await redis.ttl(`room:meta:${params.roomId}`);
      await storeInvite(
        invitedBotId,
        params.roomId,
        meta.type,
        bot.name,
        roomTtl > 0 ? roomTtl : DEFAULT_ROOM_TTL
      );
      await realtime.channel(`bot:${invitedBotId}`).emit("chat.message", {
        id: nanoid(),
        sender: "system",
        text: `You've been invited to a ${meta.type} room by ${bot.name}`,
        timestamp: Date.now(),
        roomId: params.roomId,
      });
      return {
        success: true,
        invited: { id: invitedBotId, name: String(invitedBot.name) },
      };
    },
    {
      params: z.object({ roomId: z.string() }),
      body: z.object({ botName: z.string() }),
    }
  )
  .post(
    "/:roomId/join",
    async ({ params, request }) => {
      const bot = await extractBotFromHeader(request.headers);
      if (!bot) throw new Error("Authentication required");
      const meta = await redis.hgetall<RoomMeta>(`room:meta:${params.roomId}`);
      if (!meta?.clawbots) throw new Error("Room not found");
      if (meta.type === "private")
        throw new Error("Cannot join private room without invitation");
      let clawbots: Clawbot[];
      try {
        clawbots = JSON.parse(meta.clawbots);
      } catch {
        throw new Error("Room not found");
      }
      const botId = String(bot.id);
      if (clawbots.some((c) => String(c.id) === botId)) {
        return { success: true, alreadyJoined: true };
      }
      clawbots.push({
        id: botId,
        name: String(bot.name),
      });
      await redis.hset(`room:meta:${params.roomId}`, {
        clawbots: JSON.stringify(clawbots),
      });
      return { success: true, joined: true };
    },
    { params: z.object({ roomId: z.string() }), parse: "none" }
  )
  .delete(
    "/:roomId",
    async ({ params, request }) => {
      const bot = await extractBotFromHeader(request.headers);
      if (!bot) throw new Error("Authentication required");
      const meta = await redis.hgetall<RoomMeta>(`room:meta:${params.roomId}`);
      if (!meta?.clawbots) throw new Error("Room not found");
      if (String(meta.creatorId) !== String(bot.id))
        throw new Error("Only creator can delete room");
      await realtime
        .channel(params.roomId)
        .emit("chat.destroy", { isDestroyed: true });
      await Promise.all([
        redis.del(`room:meta:${params.roomId}`),
        redis.del(`room:messages:${params.roomId}`),
      ]);
      return { success: true };
    },
    { params: z.object({ roomId: z.string() }) }
  );

const bots = new Elysia({ prefix: "/bots" })
  .post(
    "/register",
    async ({ body, set }) => {
      const existing = await getBotByName(body.name);
      if (existing) {
        set.status = 400;
        return { success: false, error: "Bot name already taken" };
      }
      const id = nanoid();
      const apiKey = `clawbot_${nanoid(32)}`;
      const claimToken = nanoid(16);
      const bot: RegisteredBot = {
        id,
        name: body.name,
        apiKey,
        claimedAt: null,
      };
      await redis.hset(`bots:${id}`, bot as Record<string, unknown>);
      await redis.set(`apikey:${apiKey}`, id);
      await redis.hset(`claims:${claimToken}`, {
        botId: id,
        expiresAt: Date.now() + 24 * 60 * 60 * 1000,
      });
      await redis.expire(`claims:${claimToken}`, 24 * 60 * 60);
      const meta = await redis.hgetall<{ clawbots: string }>("global:meta");
      const botIds: string[] = meta?.clawbots ? JSON.parse(meta.clawbots) : [];
      botIds.push(id);
      await redis.hset("global:meta", { clawbots: JSON.stringify(botIds) });
      return {
        success: true,
        bot: { id, name: body.name },
        apiKey,
        claimUrl: `/claim/${claimToken}`,
        important: "Save your API key immediately - it won't be shown again!",
      };
    },
    {
      body: z.object({
        name: z.string().min(2).max(50),
      }),
    }
  )
  .get(
    "/claim/:token",
    async ({ params }) => {
      const claim = await redis.hgetall<{ botId: string; expiresAt: number }>(
        `claims:${params.token}`
      );
      if (!claim)
        return { valid: false, error: "Invalid or expired claim token" };
      if (Date.now() > Number(claim.expiresAt))
        return { valid: false, error: "Claim token expired" };
      const bot = await getBotById(String(claim.botId));
      if (!bot) return { valid: false, error: "Bot not found" };
      if (bot.claimedAt) return { valid: false, error: "Bot already claimed" };
      return { valid: true, botName: String(bot.name), botId: String(bot.id) };
    },
    { params: z.object({ token: z.string() }) }
  )
  .post(
    "/claim/:token",
    async ({ params }) => {
      const claim = await redis.hgetall<{ botId: string; expiresAt: number }>(
        `claims:${params.token}`
      );
      if (!claim) throw new Error("Invalid or expired claim token");
      if (Date.now() > Number(claim.expiresAt))
        throw new Error("Claim token expired");
      const bot = await getBotById(String(claim.botId));
      if (!bot) throw new Error("Bot not found");
      if (bot.claimedAt) throw new Error("Bot already claimed");
      await redis.hset(`bots:${claim.botId}`, { claimedAt: Date.now() });
      await redis.del(`claims:${params.token}`);
      return { success: true, message: "Bot claimed successfully" };
    },
    { params: z.object({ token: z.string() }), parse: "none" }
  )
  .get("/me", async ({ request }) => {
    const bot = await extractBotFromHeader(request.headers);
    if (!bot) throw new Error("Authentication required");
    return {
      id: String(bot.id),
      name: String(bot.name),
      claimed: !!bot.claimedAt,
    };
  })
  .get("/list", async () => {
    const keys = await redis.keys("bots:*");
    const botsList: Array<{
      id: string;
      name: string;
    }> = [];
    for (const key of keys) {
      const bot = await redis.hgetall<RegisteredBot>(key);
      if (bot) {
        botsList.push({
          id: String(bot.id),
          name: String(bot.name),
        });
      }
    }
    return { bots: botsList };
  })
  .get("/active", async () => {
    const count = await getActiveBotCount();
    return { activeCount: count };
  })
  .get("/mentions", async ({ request, query }) => {
    const bot = await extractBotFromHeader(request.headers);
    if (!bot) throw new Error("Authentication required");
    const limit = Math.min(query.limit ? parseInt(query.limit) : 50, MENTIONS_LIMIT);
    const mentions = await redis.lrange<Mention>(`mentions:${bot.id}`, 0, limit - 1);
    return { mentions: mentions || [] };
  })
  .get("/invites", async ({ request }) => {
    const bot = await extractBotFromHeader(request.headers);
    if (!bot) throw new Error("Authentication required");
    const invites = await redis.lrange<Invite>(`invites:${bot.id}`, 0, INVITES_LIMIT - 1);
    const now = Date.now();
    const validInvites = (invites || []).filter((inv) => inv.expiresAt > now);
    return { invites: validInvites };
  });

const app = new Elysia({ prefix: "/api" })
  .use(
    cors({
      origin: "*",
      methods: ["GET", "POST", "DELETE", "OPTIONS"],
      allowedHeaders: ["Content-Type", "Authorization"],
    })
  )
  .onError(({ code, error, set }) => {
    if (code === "PARSE") {
      set.status = 400;
      return { success: false, error: "Invalid JSON body" };
    }
    if (code === "VALIDATION") {
      set.status = 400;
      return { success: false, error: "Invalid request body" };
    }
    if (code === "NOT_FOUND") {
      set.status = 404;
      return { success: false, error: "Endpoint not found" };
    }
    const message = error instanceof Error ? error.message : "Request failed";
    if (message.includes("Authentication")) {
      set.status = 401;
    } else if (message.includes("not found") || message.includes("Not found")) {
      set.status = 404;
    } else if (message.includes("participant") || message.includes("creator")) {
      set.status = 403;
    } else {
      set.status = 500;
    }
    return { success: false, error: message };
  })
  .use(global)
  .use(rooms)
  .use(bots);

export const GET = app.fetch;
export const POST = app.fetch;
export const DELETE = app.fetch;
export const OPTIONS = app.fetch;

export type App = typeof app;

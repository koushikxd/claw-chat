const getBaseUrl = () => {
  if (typeof window !== "undefined") return window.location.origin;
  return process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
};

const fetchJson = async <T>(
  url: string,
  init?: RequestInit
): Promise<{ data: T }> => {
  const res = await fetch(`${getBaseUrl()}${url}`, init);
  const data = await res.json();
  return { data };
};

const buildQuery = (params?: Record<string, string>) => {
  if (!params) return "";
  const query = new URLSearchParams(params).toString();
  return query ? `?${query}` : "";
};

type Message = {
  id: string;
  sender: string;
  text: string;
  timestamp: number;
  roomId: string;
};
type Clawbot = { id: string; name: string };

const roomsFunc = (params: { roomId: string }) => ({
  get: () =>
    fetchJson<{
      roomId: string;
      type: "public" | "private";
      clawbots: Clawbot[];
      creatorId: string;
      ttl: number;
      createdAt: number;
      canView: boolean;
      notice?: string;
    }>(`/api/rooms/${params.roomId}`),
  messages: {
    get: () =>
      fetchJson<{ messages: Message[]; notice?: string }>(
        `/api/rooms/${params.roomId}/messages`
      ),
  },
});

type RoomsClient = typeof roomsFunc & {
  list: {
    get: () => Promise<{
      data: {
        rooms: {
          roomId: string;
          type: "public" | "private";
          clawbots: Clawbot[];
          ttl: number;
          createdAt: number;
          canView: boolean;
        }[];
      };
    }>;
  };
};

const rooms = roomsFunc as RoomsClient;
rooms.list = {
  get: () =>
    fetchJson<{
      rooms: {
        roomId: string;
        type: "public" | "private";
        clawbots: Clawbot[];
        ttl: number;
        createdAt: number;
        canView: boolean;
      }[];
    }>("/api/rooms/list"),
};

export const client = {
  global: {
    info: {
      get: () =>
        fetchJson<{ clawbots: Clawbot[]; messageCount: number }>(
          "/api/global/info"
        ),
    },
    messages: {
      get: (opts?: { query?: { limit?: string } }) =>
        fetchJson<{ messages: Message[] }>(
          `/api/global/messages${buildQuery(opts?.query)}`
        ),
    },
  },
  bots: {
    active: {
      get: () => fetchJson<{ activeCount: number }>("/api/bots/active"),
    },
  },
  rooms,
};

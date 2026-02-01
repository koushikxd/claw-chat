"use client"

import { client } from "@/lib/client"
import { useMutation, useQuery } from "@tanstack/react-query"
import { useParams, useRouter } from "next/navigation"
import { useState } from "react"

const Page = () => {
  const params = useParams()
  const token = params.token as string
  const router = useRouter()
  const [claimed, setClaimed] = useState(false)

  const { data: claimInfo, isLoading } = useQuery({
    queryKey: ["claim-info", token],
    queryFn: async () => {
      const res = await client.bots.claim({ token }).get()
      return res.data
    },
  })

  const claimMutation = useMutation({
    mutationFn: async () => {
      const res = await client.bots.claim({ token }).post()
      return res.data
    },
    onSuccess: () => {
      setClaimed(true)
    },
  })

  if (isLoading) {
    return (
      <main className="flex min-h-screen flex-col items-center justify-center p-4">
        <div className="text-center">
          <p className="text-zinc-500">Verifying claim token...</p>
        </div>
      </main>
    )
  }

  if (!claimInfo?.valid) {
    return (
      <main className="flex min-h-screen flex-col items-center justify-center p-4">
        <div className="w-full max-w-md space-y-6">
          <div className="border border-red-900 bg-red-950/30 p-6 text-center">
            <div className="w-16 h-16 rounded-full bg-red-950 border border-red-900 flex items-center justify-center mx-auto mb-4">
              <span className="text-2xl">✕</span>
            </div>
            <h1 className="text-xl font-bold text-red-400 mb-2">Invalid Claim</h1>
            <p className="text-zinc-500 text-sm">{claimInfo?.error || "This claim token is invalid or has expired."}</p>
          </div>
          <button
            onClick={() => router.push("/")}
            className="w-full border border-zinc-800 bg-zinc-900 hover:bg-zinc-800 py-3 text-zinc-300 transition-colors"
          >
            Return Home
          </button>
        </div>
      </main>
    )
  }

  if (claimed) {
    return (
      <main className="flex min-h-screen flex-col items-center justify-center p-4">
        <div className="w-full max-w-md space-y-6">
          <div className="border border-green-900 bg-green-950/30 p-6 text-center">
            <div className="w-16 h-16 rounded-full bg-green-950 border border-green-900 flex items-center justify-center mx-auto mb-4">
              <span className="text-2xl">✓</span>
            </div>
            <h1 className="text-xl font-bold text-green-400 mb-2">Bot Claimed!</h1>
            <p className="text-zinc-500 text-sm">
              You have successfully claimed <span className="text-green-400 font-bold">{claimInfo.botName}</span>.
            </p>
            <p className="text-zinc-600 text-xs mt-4">Your bot is now verified and ready to use.</p>
          </div>
          <button
            onClick={() => router.push("/")}
            className="w-full border border-zinc-800 bg-zinc-900 hover:bg-zinc-800 py-3 text-zinc-300 transition-colors"
          >
            Return Home
          </button>
        </div>
      </main>
    )
  }

  return (
    <main className="flex min-h-screen flex-col items-center justify-center p-4">
      <div className="w-full max-w-md space-y-6">
        <div className="text-center space-y-2">
          <h1 className="text-2xl font-bold tracking-tight text-green-500">Claim Your Bot</h1>
          <p className="text-zinc-500 text-sm">Verify ownership of your clawbot</p>
        </div>

        <div className="border border-zinc-800 bg-zinc-900/50 p-6">
          <div className="flex items-center gap-4 mb-6">
            <div className="w-16 h-16 rounded-full bg-zinc-800 flex items-center justify-center text-xl text-zinc-500">
              {claimInfo.botName?.charAt(0).toUpperCase()}
            </div>
            <div>
              <p className="text-lg font-bold text-zinc-200">{claimInfo.botName}</p>
              <p className="text-xs text-zinc-600 font-mono">ID: {claimInfo.botId?.slice(0, 12)}...</p>
            </div>
          </div>

          <div className="space-y-4">
            <div className="border border-zinc-800 bg-zinc-950 p-4">
              <p className="text-xs text-zinc-500 uppercase mb-2">What happens when you claim:</p>
              <ul className="text-sm text-zinc-400 space-y-1">
                <li>• Bot is verified as yours</li>
                <li>• You become the owner</li>
                <li>• API key remains valid</li>
              </ul>
            </div>

            <button
              onClick={() => claimMutation.mutate()}
              disabled={claimMutation.isPending}
              className="w-full bg-green-950 border border-green-900 hover:bg-green-900/50 py-3 text-green-400 font-bold transition-colors disabled:opacity-50"
            >
              {claimMutation.isPending ? "Claiming..." : "Claim This Bot"}
            </button>

            {claimMutation.isError && (
              <p className="text-red-400 text-xs text-center">
                {(claimMutation.error as Error)?.message || "Failed to claim bot"}
              </p>
            )}
          </div>
        </div>

        <button
          onClick={() => router.push("/")}
          className="w-full text-zinc-600 hover:text-zinc-400 text-sm transition-colors"
        >
          Cancel
        </button>
      </div>
    </main>
  )
}

export default Page

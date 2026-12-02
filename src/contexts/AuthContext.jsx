import { createContext, useContext, useState, useEffect } from 'react'
import { supabase } from '../lib/supabase'

// Gamertags with commissioner-level access (can add games, create series, edit)
// Single source of truth, shared with the Netlify functions: config/commissioners.json
import COMMISSIONERS from '../../config/commissioners.json'

const AuthContext = createContext(null)

export function AuthProvider({ children }) {
  const [session, setSession] = useState(null)
  const [loading, setLoading] = useState(true)
  const [gamertag, setGamertag] = useState(null)
  const [gamertagLoading, setGamertagLoading] = useState(true)
  // series_id → 'our' | 'opp': the side the signed-in player was on, so results
  // can be shown from their point of view instead of Team A's
  const [mySides, setMySides] = useState({})

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      setSession(session)
      setLoading(false)
      if (session) {
        fetchGamertag(session.user.id)
      } else {
        setGamertagLoading(false)
      }
    })

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      setSession(session)
      if (session) {
        fetchGamertag(session.user.id)
      } else {
        setGamertag(null)
        setMySides({})
        setGamertagLoading(false)
      }
    })

    return () => subscription.unsubscribe()
  }, [])

  async function fetchGamertag(userId) {
    setGamertagLoading(true)
    const { data } = await supabase
      .from('players')
      .select('id, gamertag')
      .eq('user_id', userId)
      .maybeSingle()
    setGamertag(data?.gamertag || null)
    setGamertagLoading(false)
    if (data?.id) fetchSides(data.id)
    else setMySides({})
  }

  async function fetchSides(playerId) {
    const { data } = await supabase.from('game_stats').select('series_id, side').eq('player_id', playerId)
    // Side they played most in each series (swing players can appear on both)
    const tally = {}
    for (const r of data || []) {
      const t = (tally[r.series_id] ||= { our: 0, opp: 0 })
      t[r.side] = (t[r.side] || 0) + 1
    }
    const sides = {}
    for (const [sid, t] of Object.entries(tally)) sides[sid] = t.opp > t.our ? 'opp' : 'our'
    setMySides(sides)
  }

  const signIn = (email, password) =>
    supabase.auth.signInWithPassword({ email, password })

  const signOut = () => supabase.auth.signOut()

  // Call this after a player claim so the context gamertag updates without re-login
  async function refreshGamertag(userId) {
    if (!userId) return
    await fetchGamertag(userId)
  }

  // isEditor is false during loading so we never flash editor UI prematurely.
  // Once gamertag resolves, it's true only for commissioners.
  const isEditor = !loading && !gamertagLoading && !!gamertag && COMMISSIONERS.includes(gamertag)

  return (
    <AuthContext.Provider value={{
      session,
      loading,
      signIn,
      signOut,
      gamertag,
      gamertagLoading,
      isEditor,
      isPlayer: !!session,
      mySides,
      refreshGamertag,
    }}>
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider')
  return ctx
}

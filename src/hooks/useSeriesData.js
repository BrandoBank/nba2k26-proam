import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'

// series_rankings for a given series, or all finalized rankings across series
export function useSeriesRankings(seriesId = null, { finalized = false } = {}) {
  const [data, setData] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)

  useEffect(() => {
    let cancelled = false
    async function fetch() {
      setLoading(true)
      setError(null)
      const q = supabase
        .from('series_rankings')
        .select('*, players(gamertag,display_name)')
        .order('rank_in_tier')
      if (seriesId) q.eq('series_id', seriesId)
      if (finalized) q.eq('finalized', true)
      const { data: rows, error: err } = await q
      if (!cancelled) {
        if (err) setError(err.message)
        else setData(rows || [])
        setLoading(false)
      }
    }
    fetch()
  }, [seriesId, finalized])

  return { data, loading, error }
}

// series_player_stats for a given series (or all rows when seriesId is null)
export function useSeriesPlayerStats(seriesId = null) {
  const [data, setData] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)

  useEffect(() => {
    let cancelled = false
    async function fetch() {
      setLoading(true)
      setError(null)
      const q = supabase.from('series_player_stats').select('*')
      if (seriesId) q.eq('series_id', seriesId)
      const { data: rows, error: err } = await q
      if (!cancelled) {
        if (err) setError(err.message)
        else setData(rows || [])
        setLoading(false)
      }
    }
    fetch()
    return () => { cancelled = true }
  }, [seriesId])

  return { data, loading, error }
}

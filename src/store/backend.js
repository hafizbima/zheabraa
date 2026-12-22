import supabaseBackend from './backends/supabase.js'
import localBackend from './backends/local.js'
import { localMode, privateMode } from '../lib/config.js'

export default localMode && !privateMode ? localBackend : supabaseBackend

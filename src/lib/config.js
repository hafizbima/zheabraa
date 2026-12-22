// Public UI settings are not authorization; Supabase must enforce account access.
export const privateMode = import.meta.env.VITE_PRIVATE_MODE === 'true' || (import.meta.env.PROD && import.meta.env.VITE_PRIVATE_MODE !== 'false')
export const localMode = import.meta.env.VITE_BACKEND === 'local'
export const configurationError = (!localMode && (!import.meta.env.VITE_SUPABASE_URL || !import.meta.env.VITE_SUPABASE_ANON_KEY)) || (privateMode && localMode)

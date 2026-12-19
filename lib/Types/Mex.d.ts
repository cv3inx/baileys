export const XWAPaths: any;
export const QueryIds: any;
export type NewsletterViewRole = 'ADMIN' | 'GUEST' | 'OWNER' | 'SUBSCRIBER'
export interface NewsletterMetadata {
	id: string
	owner?: string
	name: string
	description?: string
	invite?: string
	creation_time?: number
	subscribers?: number
	picture?: {
		url?: string
		directPath?: string
		mediaKey?: string
		id?: string
	}
	verification?: 'VERIFIED' | 'UNVERIFIED'
	reaction_codes?: {
		code: string
		count: number
	}[]
	mute_state?: 'ON' | 'OFF'
	state?: {
		type: string
	}
	thread_metadata?: {
		creation_time?: number
		name?: string
		description?: string
		handle?: string | null
		invite?: string
		picture?: {
			id: string
			direct_path: string
			type: string
		} | null
		preview?: {
			id: string
			direct_path: string
			type: string
		} | null
		subscribers_count?: string
		verification?: 'VERIFIED' | 'UNVERIFIED'
		settings?: {
			reaction_codes?: {
				value: string
			}
		}
	}
	viewer_metadata?: {
		mute?: 'ON' | 'OFF'
		role?: NewsletterViewRole
		settings?: {
			type: string
			value: string
		}[]
	} | null
}

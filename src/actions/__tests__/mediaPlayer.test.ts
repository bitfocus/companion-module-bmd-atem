import { beforeEach, describe, expect, test, vi } from 'vitest'
import type { Atem } from 'atem-connection'
import { Enums } from 'atem-connection'
import { createMediaPlayerActions } from '../mediaPlayer.js'
import { ALL_MODELS } from '../../models/index.js'
import type { ModelSpec } from '../../models/types.js'
import type { InstanceBaseExt } from '../../util.js'
import { makeMockAtem, makeTestState } from '../../__tests__/helpers.js'

// Tier 2: learn<->callback INVERSE tests.
//
// These do NOT assert "the callback subtracts 1" (that would just mirror the
// implementation). Instead they assert that for a constructed state, feeding
// learn()'s output back into callback() reproduces that same state's protocol
// call. The anchor is the hand-built state expressed in protocol terms, so the
// loop only closes if learn and callback agree on every index/source mapping.
//
// Limits (by design): a *compensating* error present in both learn and callback
// would still round-trip, and actions with no learn counterpart get no coverage.

const MODEL: ModelSpec = ALL_MODELS.find((m) => m.media.players > 0 && m.media.clips >= 3 && m.media.stills >= 5)!

function makeMockInstance(): { instance: InstanceBaseExt; log: ReturnType<typeof vi.fn> } {
	const log = vi.fn()
	return {
		instance: { log } as unknown as InstanceBaseExt,
		log,
	}
}

function withVideoMode(atem: Atem, videoMode: { width: number; height: number } | undefined): Atem {
	return new Proxy(atem, {
		get(target, prop, receiver) {
			if (prop === 'videoMode') return videoMode
			return Reflect.get(target, prop, receiver)
		},
	})
}

interface PlayerOverrides {
	sourceType: Enums.MediaSourceType
	stillIndex: number
	clipIndex: number
}
function setPlayer(state: ReturnType<typeof makeTestState>, index: number, overrides: PlayerOverrides): void {
	state.state.media.players[index] = {
		playing: false,
		loop: false,
		atBeginning: true,
		clipFrame: 0,
		...overrides,
	}
}

// Convenience to invoke the Companion action callbacks without the full context type.
type AnyDef = { callback: (info: any, ctx?: any) => unknown; learn?: (info: any, ctx?: any) => any }

// 1x1 transparent PNG data URL
const ONE_BY_ONE_PNG_DATA_URL =
	'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='

describe('mediaPlayerSource learn<->callback inverse', () => {
	let mock: ReturnType<typeof makeMockAtem>
	let state: ReturnType<typeof makeTestState>
	let mockInstance: ReturnType<typeof makeMockInstance>

	beforeEach(() => {
		mock = makeMockAtem()
		state = makeTestState()
		mockInstance = makeMockInstance()
	})

	test('a still loaded in the state round-trips back to the same still + player index', async () => {
		setPlayer(state, 0, { sourceType: Enums.MediaSourceType.Still, stillIndex: 4, clipIndex: 0 })

		const actions = createMediaPlayerActions(mockInstance.instance, mock.atem, MODEL, state)
		const def = actions.mediaPlayerSource as unknown as AnyDef

		// learn what is currently in the state for media player 1 (1-based)...
		const learned = def.learn!({ options: { mediaplayer: 1, source: '', defaultClip: false } })
		// ...then apply it back through the callback.
		await def.callback({ options: { mediaplayer: 1, ...learned } })

		const call = mock.onlyCall('setMediaPlayerSource')
		const [props, playerIndex] = call.args as [{ sourceType: number; stillIndex: number }, number]
		expect(playerIndex).toBe(0) // media player 1 maps to protocol index 0, consistently both ways
		expect(props.sourceType).toBe(Enums.MediaSourceType.Still)
		expect(props.stillIndex).toBe(4)
	})

	test('the player index is consistent for a non-first player', async () => {
		setPlayer(state, 1, { sourceType: Enums.MediaSourceType.Still, stillIndex: 2, clipIndex: 0 })

		const actions = createMediaPlayerActions(mockInstance.instance, mock.atem, MODEL, state)
		const def = actions.mediaPlayerSource as unknown as AnyDef

		const learned = def.learn!({ options: { mediaplayer: 2, source: '', defaultClip: false } })
		await def.callback({ options: { mediaplayer: 2, ...learned } })

		const call = mock.onlyCall('setMediaPlayerSource')
		const [props, playerIndex] = call.args as [{ stillIndex: number }, number]
		expect(playerIndex).toBe(1)
		expect(props.stillIndex).toBe(2)
	})

	test('a clip loaded in the state round-trips back to the same clip', async () => {
		setPlayer(state, 0, { sourceType: Enums.MediaSourceType.Clip, stillIndex: 0, clipIndex: 2 })

		const actions = createMediaPlayerActions(mockInstance.instance, mock.atem, MODEL, state)
		const def = actions.mediaPlayerSource as unknown as AnyDef

		const learned = def.learn!({ options: { mediaplayer: 1, source: '', defaultClip: false } })
		await def.callback({ options: { mediaplayer: 1, ...learned } })

		const call = mock.onlyCall('setMediaPlayerSource')
		const [props] = call.args as [{ sourceType: number; clipIndex: number }, number]
		expect(props.sourceType).toBe(Enums.MediaSourceType.Clip)
		expect(props.clipIndex).toBe(2)
	})
})

describe('mediaUploadStill', () => {
	let mock: ReturnType<typeof makeMockAtem>
	let state: ReturnType<typeof makeTestState>
	let mockInstance: ReturnType<typeof makeMockInstance>

	beforeEach(() => {
		mock = makeMockAtem()
		state = makeTestState()
		mockInstance = makeMockInstance()
	})

	test('logs a warning and skips upload when videoMode is unknown', async () => {
		const actions = createMediaPlayerActions(
			mockInstance.instance,
			withVideoMode(mock.atem, undefined),
			MODEL,
			state,
		)
		const def = actions.mediaUploadStill as unknown as AnyDef

		await def.callback({
			options: {
				source: 'still1',
				defaultClip: false,
				image: ONE_BY_ONE_PNG_DATA_URL,
				name: 'Logo',
				description: '',
				scaleMode: 'Fit',
			},
		})

		expect(mock.calls).toHaveLength(0)
		expect(mockInstance.log).toHaveBeenCalledWith('warn', expect.stringContaining('video mode'))
	})

	test('decodes, encodes, and uploads a PNG data URL to the target still slot', async () => {
		const actions = createMediaPlayerActions(
			mockInstance.instance,
			withVideoMode(mock.atem, { width: 64, height: 36 }),
			MODEL,
			state,
		)
		const def = actions.mediaUploadStill as unknown as AnyDef

		await def.callback({
			options: {
				source: 'still3',
				defaultClip: false,
				image: ONE_BY_ONE_PNG_DATA_URL,
				name: '  ',
				description: 'Test still',
				scaleMode: 'Fit',
			},
		})

		const call = mock.onlyCall('uploadStill')
		const [slot, encoded, name, description] = call.args as [
			number,
			{ encodedData: Buffer; rawDataLength: number; isRleEncoded: boolean; hash: string | null },
			string,
			string,
		]
		expect(slot).toBe(2)
		expect(encoded.rawDataLength).toBe(64 * 36 * 4)
		expect(encoded.isRleEncoded).toBe(false)
		expect(encoded.encodedData.length).toBe(64 * 36 * 4)
		expect(encoded.hash).toBeTruthy()
		expect(name).toBe('Still 3')
		expect(description).toBe('Test still')
	})

	test('logs an error for SVG data URLs instead of uploading', async () => {
		const actions = createMediaPlayerActions(
			mockInstance.instance,
			withVideoMode(mock.atem, { width: 64, height: 36 }),
			MODEL,
			state,
		)
		const def = actions.mediaUploadStill as unknown as AnyDef

		await def.callback({
			options: {
				source: 'still1',
				defaultClip: false,
				image: 'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=',
				name: 'Icon',
				description: '',
				scaleMode: 'Fit',
			},
		})

		expect(mock.calls).toHaveLength(0)
		expect(mockInstance.log).toHaveBeenCalledWith('error', expect.stringContaining('SVG'))
	})
})

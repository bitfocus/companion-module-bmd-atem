import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { AtemStateUtil } from 'atem-connection'
import { createDownstreamKeyerActions } from '../downstreamKeyer.js'
import { createUpstreamKeyerCommonActions } from '../mixeffect/upstreamKeyerCommon.js'
import { createUpstreamKeyerLumaChromaActions } from '../mixeffect/upstreamKeyerLumaChroma.js'
import { createUpstreamKeyerPatternActions } from '../mixeffect/upstreamKeyerPattern.js'
import { AtemTransitions } from '../../transitions.js'
import { ALL_MODELS } from '../../models/index.js'
import { makeMockAtem, makeTestState } from '../../__tests__/helpers.js'

// The keyer property actions can tween their numeric fields over a transition time, like the DVE
// action. These check that a timed change steps from the current switcher value to the target,
// that non-numeric fields ride along unchanged, and that no time still sends a single command.

type AnyDef = { callback: (info: any) => unknown }

const USK_MODEL = ALL_MODELS.find((m) => m.USKs > 0 && m.DVEs > 0)!
const DSK_MODEL = ALL_MODELS.find((m) => m.DSKs > 0)!

let mock: ReturnType<typeof makeMockAtem>
let state: ReturnType<typeof makeTestState>
let transitions: AtemTransitions

beforeEach(() => {
	vi.useFakeTimers()
	mock = makeMockAtem()
	state = makeTestState()
	transitions = new AtemTransitions({ fadeFps: 10 }) // one step every 100ms
})
afterEach(() => {
	transitions.stopAll()
	vi.useRealTimers()
})

function argsOf(method: string): Record<string, unknown>[] {
	return mock.calls.filter((c) => c.method === method).map((c) => c.args[0] as Record<string, unknown>)
}

function seedUSK(props: Record<string, unknown>) {
	AtemStateUtil.getMixEffect(state.state, 0).upstreamKeyers[0] = props as any
}

function seedDSK(properties: Record<string, unknown>) {
	state.state.video.downstreamKeyers[0] = {
		onAir: false,
		inTransition: false,
		isAuto: false,
		remainingFrames: 0,
		sources: { fillSource: 1, cutSource: 0 },
		properties,
	} as any
}

function expectTween(calls: Record<string, unknown>[], key: string, target: number) {
	expect(calls).toHaveLength(5) // 500ms at 10fps
	const values = calls.map((c) => c[key] as number)
	for (let i = 1; i < values.length; i++) expect(values[i]).toBeGreaterThan(values[i - 1])
	expect(values[values.length - 1]).toBe(target)
}

describe('keyer property animation', () => {
	test('USK mask tweens the edges and passes maskEnabled through', async () => {
		seedUSK({ maskSettings: { maskEnabled: false, maskTop: 0, maskBottom: 0, maskLeft: 0, maskRight: 0 } })
		const def = createUpstreamKeyerCommonActions(mock.atem, USK_MODEL, transitions, state)
			.uskMaskLumaChromaPattern as unknown as AnyDef

		await def.callback({
			options: {
				mixeffect: 1,
				key: 1,
				properties: ['maskEnabled', 'maskTop'],
				maskEnabled: true,
				maskTop: 9,
				transitionRate: 500,
			},
		})
		await vi.advanceTimersByTimeAsync(600)

		const calls = argsOf('setUpstreamKeyerMaskSettings')
		expectTween(calls, 'maskTop', 9000)
		for (const c of calls) expect(c.maskEnabled).toBe(true)
	})

	test('USK luma tweens clip and gain', async () => {
		seedUSK({ lumaSettings: { preMultiplied: false, clip: 0, gain: 0, invert: false } })
		const def = createUpstreamKeyerLumaChromaActions(mock.atem, USK_MODEL, transitions, state)
			.uskLumaProperties as unknown as AnyDef

		await def.callback({
			options: { mixeffect: 1, key: 1, properties: ['clip', 'gain'], clip: 50, gain: 80, transitionRate: 500 },
		})
		await vi.advanceTimersByTimeAsync(600)

		const calls = argsOf('setUpstreamKeyerLumaSettings')
		expectTween(calls, 'clip', 500)
		expect(calls[calls.length - 1].gain).toBe(800)
	})

	test('USK pattern tweens size', async () => {
		seedUSK({
			patternSettings: { style: 0, size: 0, symmetry: 0, softness: 0, positionX: 0, positionY: 0, invert: false },
		})
		const def = createUpstreamKeyerPatternActions(mock.atem, USK_MODEL, transitions, state)
			.uskPatternProperties as unknown as AnyDef

		await def.callback({ options: { mixeffect: 1, key: 1, properties: ['size'], size: 40, transitionRate: 500 } })
		await vi.advanceTimersByTimeAsync(600)

		expectTween(argsOf('setUpstreamKeyerPatternSettings'), 'size', 4000)
	})

	test('DSK mask tweens the edges', async () => {
		seedDSK({ mask: { enabled: true, top: 0, bottom: 0, left: 0, right: 0 } })
		const def = createDownstreamKeyerActions(mock.atem, DSK_MODEL, transitions, state).dskMask as unknown as AnyDef

		await def.callback({ options: { key: 1, properties: ['maskLeft'], maskLeft: -16, transitionRate: 500 } })
		await vi.advanceTimersByTimeAsync(600)

		const calls = argsOf('setDownstreamKeyMaskSettings')
		expect(calls).toHaveLength(5)
		expect(calls[calls.length - 1].left).toBe(-16000)
	})

	test('DSK pre-multiplied key tweens clip', async () => {
		seedDSK({ tie: false, rate: 25, preMultiply: false, clip: 0, gain: 0, invert: false })
		const def = createDownstreamKeyerActions(mock.atem, DSK_MODEL, transitions, state)
			.dskPreMultipliedKey as unknown as AnyDef

		await def.callback({ options: { key: 1, properties: ['clip'], clip: 30, transitionRate: 500 } })
		await vi.advanceTimersByTimeAsync(600)

		expectTween(argsOf('setDownstreamKeyGeneralProperties'), 'clip', 300)
	})

	test('with no transition time the change is sent once, immediately', async () => {
		seedDSK({ mask: { enabled: true, top: 0, bottom: 0, left: 0, right: 0 } })
		const def = createDownstreamKeyerActions(mock.atem, DSK_MODEL, transitions, state).dskMask as unknown as AnyDef

		await def.callback({ options: { key: 1, properties: ['maskTop'], maskTop: 9 } })

		expect(argsOf('setDownstreamKeyMaskSettings')).toEqual([{ top: 9000 }])
	})
})

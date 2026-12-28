import { describe, expect, test } from 'vitest'
import { Atem, Commands, type AtemState } from 'atem-connection'
import { createColorGeneratorActions } from '../colorGenerator.js'
import { ModelSpecTVSHD8 } from '../../models/tvshd8.js'
import { makeMockAtem, makeTestState } from '../../__tests__/helpers.js'

type Def = { callback: (info: any) => unknown; learn: (info: any) => any; options: any[] }

describe('color generator actions', () => {
	test.each([
		[0xff0000, 0, 1000, 500],
		[0x00ff00, 1200, 1000, 500],
		[0x0000ff, 2400, 1000, 500],
		[0xffff00, 600, 1000, 500],
		[0x00ffff, 1800, 1000, 500],
		[0xff00ff, 3000, 1000, 500],
		[0x000000, 0, 0, 0],
		[0xffffff, 0, 0, 1000],
		[0x808080, 0, 0, 500],
		[0x2962c4, 2180, 650, 460],
	])('sends RGB %i directly with correct protocol units', async (color, hue, saturation, luma) => {
		for (const generator of [1, 2]) {
			const mock = makeMockAtem()
			const def = createColorGeneratorActions(mock.atem, ModelSpecTVSHD8, makeTestState())
				.colorGeneratorSetColor as unknown as Def
			await def.callback({ options: { generator, color } })
			expect(mock.calls).toEqual([
				{ method: 'setColorGeneratorColour', args: [{ hue, saturation, luma }, generator - 1] },
			])
		}
	})

	test('uses reported source names, keeping existing one-based palette option IDs', () => {
		const state = makeTestState()
		state.state.inputs[2002] = { longName: 'Custom blue', shortName: 'Blue' } as AtemState['inputs'][number]
		const actions = createColorGeneratorActions(undefined, ModelSpecTVSHD8, state)
		for (const action of [actions.colorGeneratorSetColor, actions.colorGeneratorSetHsl]) {
			const picker = (action as unknown as Def).options.find((option) => option.id === 'generator')
			expect(picker.choices).toEqual([
				{ id: 1, label: 'Color 1' },
				{ id: 2, label: 'Custom blue' },
			])
			expect(picker.allowInvalidValues).not.toBe(true) // Companion validates the selection.
		}
	})

	test('sends exact CClV bytes via the real library, for Color 2', async () => {
		const atem = new Atem()
		try {
			const packets: Array<{ name: string; bytes: number[] }> = []
			// Intercept transport rather than connecting to an ATEM.
			atem.sendCommand = async (command) => {
				const cmd = command as Commands.ColorGeneratorCommand
				packets.push({ name: Commands.ColorGeneratorCommand.rawName, bytes: [...cmd.serialize()] })
			}
			const def = createColorGeneratorActions(atem, ModelSpecTVSHD8, makeTestState())
				.colorGeneratorSetHsl as unknown as Def
			await def.callback({ options: { generator: 2, hue: 240, saturation: 100, luma: 50 } })
			expect(packets).toEqual([{ name: 'CClV', bytes: [7, 1, 9, 96, 3, 232, 1, 244] }])
		} finally {
			await atem.destroy()
		}
	})

	test('learns RGB and exact HSL from a real ColV update', async () => {
		const state = makeTestState()
		Commands.ColorGeneratorUpdateCommand.deserialize(Buffer.from([1, 0, 9, 96, 3, 232, 1, 244])).applyToState(
			state.state,
		)
		const mock = makeMockAtem()
		const actions = createColorGeneratorActions(mock.atem, ModelSpecTVSHD8, state)
		const rgb = actions.colorGeneratorSetColor as unknown as Def
		const hsl = actions.colorGeneratorSetHsl as unknown as Def
		expect(rgb.learn({ options: { generator: 2 } })).toEqual({ color: 0x0000ff })
		expect(hsl.learn({ options: { generator: 2 } })).toEqual({ hue: 240, saturation: 100, luma: 50 })
		expect(rgb.learn({ options: { generator: 1 } })).toBeUndefined()
		await hsl.callback({ options: { generator: 2, ...hsl.learn({ options: { generator: 2 } }) } })
		expect(mock.onlyCall('setColorGeneratorColour').args).toEqual([{ hue: 2400, saturation: 1000, luma: 500 }, 1])
	})

	test('rejects invalid numeric input, excludes unsupported models and handles missing connections', async () => {
		const mock = makeMockAtem()
		const state = makeTestState()
		const actions = createColorGeneratorActions(mock.atem, ModelSpecTVSHD8, state)
		const rgb = actions.colorGeneratorSetColor as unknown as Def
		const hsl = actions.colorGeneratorSetHsl as unknown as Def
		for (const color of [-1, 0x1000000, NaN, Infinity, '#ff0000', 1.5, null])
			await rgb.callback({ options: { generator: 1, color } })
		for (const options of [
			{ generator: 1, hue: 361, saturation: 100, luma: 50 },
			{ generator: 1, hue: 0, saturation: -1, luma: 50 },
			{ generator: 1, hue: 0, saturation: 100, luma: NaN },
		])
			await hsl.callback({ options })
		expect(mock.calls).toEqual([])
		const unsupported = createColorGeneratorActions(mock.atem, { ...ModelSpecTVSHD8, inputs: [] }, state)
		expect(unsupported.colorGeneratorSetColor).toBeUndefined()
		const offline = createColorGeneratorActions(undefined, ModelSpecTVSHD8, state)
			.colorGeneratorSetColor as unknown as Def
		await expect(offline.callback({ options: { generator: 1, color: 0xff0000 } })).resolves.toBeUndefined()
	})
})

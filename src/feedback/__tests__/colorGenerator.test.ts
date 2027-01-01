import { describe, expect, test, vi } from 'vitest'
import { Commands } from 'atem-connection'
import { createColorGeneratorFeedbacks } from '../colorGenerator.js'
import { ModelSpecTVSHD8 } from '../../models/tvshd8.js'
import { makeTestState } from '../../__tests__/helpers.js'
import AtemInstance from '../../main.js'
import { InitVariables } from '../../variables/lib.js'
import type { InstanceBaseExt } from '../../util.js'

describe('color generator live readback', () => {
	test('updates feedback and variables from received ColV packets, independently for each generator', async () => {
		const wrappedState = makeTestState()
		const feedback = createColorGeneratorFeedbacks(ModelSpecTVSHD8, wrappedState).colorGeneratorColor as unknown as {
			callback: (info: any) => unknown
		}
		const read = (generator: number) => feedback.callback({ options: { generator } })
		const instance = {
			wrappedState: { ...wrappedState, mediaPoolCache: { checkUpdatedState: vi.fn() } },
			config: {},
			parseIpAndPort: () => null,
			setVariableDefinitions: vi.fn(),
			setVariableValues: vi.fn(),
			checkFeedbacks: vi.fn(),
			invalidateCachedTallyState: () => new Set(),
		}
		InitVariables(instance as unknown as InstanceBaseExt, ModelSpecTVSHD8, wrappedState)
		expect(instance.setVariableDefinitions.mock.calls[0][0]).toHaveProperty('color_generator_1_hex')
		expect(instance.setVariableValues.mock.calls[0][0].color_generator_1_hex).toBeUndefined()
		expect(await read(1)).toEqual({})
		expect(await read(2)).toEqual({})

		// Exercise the module's actual stateChanged handler, not just the conversion.
		const processStateChange = (
			AtemInstance.prototype as unknown as {
				processStateChange: (state: typeof wrappedState.state, paths: string[]) => void
			}
		).processStateChange
		const receive = (index: number, hue: number, saturation: number, luma: number) => {
			const raw = Buffer.alloc(8)
			raw.writeUInt8(index, 0)
			raw.writeUInt16BE(hue, 2)
			raw.writeUInt16BE(saturation, 4)
			raw.writeUInt16BE(luma, 6)
			const path = Commands.ColorGeneratorUpdateCommand.deserialize(raw).applyToState(wrappedState.state)
			processStateChange.call(instance, wrappedState.state, [path])
		}

		receive(0, 1200, 1000, 500)
		expect(instance.checkFeedbacks).toHaveBeenLastCalledWith('colorGeneratorColor')
		expect(instance.setVariableValues).toHaveBeenLastCalledWith({
			color_generator_1_hex: '#00ff00',
			color_generator_1_hue: 120,
			color_generator_1_saturation: 100,
			color_generator_1_luma: 50,
		})
		expect(await read(1)).toEqual({ bgcolor: 0x00ff00 })
		expect(await read(2)).toEqual({})

		receive(1, 2400, 1000, 500)
		expect(await read(2)).toEqual({ bgcolor: 0x0000ff })
		expect(await read(1)).toEqual({ bgcolor: 0x00ff00 })

		// A new value on the switcher must replace the old value even without an action.
		receive(0, 0, 0, 0)
		expect(await read(1)).toEqual({ bgcolor: 0x000000 })
		expect(await read(2)).toEqual({ bgcolor: 0x0000ff })
		expect(instance.setVariableValues).toHaveBeenLastCalledWith({
			color_generator_1_hex: '#000000',
			color_generator_1_hue: 0,
			color_generator_1_saturation: 0,
			color_generator_1_luma: 0,
		})
	})

	test('does not advertise feedback on an unsupported model', () => {
		expect(
			createColorGeneratorFeedbacks({ ...ModelSpecTVSHD8, inputs: [] }, makeTestState()).colorGeneratorColor,
		).toBeUndefined()
	})
})

## Blackmagic Design ATEM

Should work with all models of Blackmagic Design ATEM mixers.

Firmware versions 7.5.2 and later are known to work, other versions may experience problems.  
Firmware versions after 20.2 are not verified to be working at the time of writing, but they likely will work fine.

Devices must be controlled over a network, USB control is NOT supported.

**Available commands for Blackmagic Design ATEM**

- Set input on Program
- Set input on Preview
- Set inputs on Upstream KEY
- Set inputs on Downstream KEY
- Set AUX bus
- Set Upstream KEY OnAir
- Auto DSK Transition
- Tie DSK to transition
- Set Downstream Key On Air
- CUT operation
- AUTO transition operation
- Change transition type
- Change transition selection
- Change transition selection component
- Change transition rate
- Set fade to black rate
- Execute fade to/from black
- Run MACRO
- Continue MACRO
- Stop MACROS
- Change MV window source
- Set SuperSource box On Air
- Change SuperSource box source
- Change SuperSource geometry properties
- Offset SuperSource geometry properties
- Change media player source
- Cycle media player source
- Upload still to media pool
- Mini-pro recording control
- Mini-pro streaming control
- Classic audio inputs control
- Fairlight audio inputs control

## Uploading stills

The **Media pool: Upload still** action uploads an image to a still slot. The image must be a PNG or JPEG data url (`data:image/png;base64,...`), and is best provided with a variable or expression referencing an image, rather than pasting it into the action.

The image is scaled to match the resolution of the switcher. Uploading can take several seconds, depending on the resolution and network.

If the same image has already been uploaded to the slot, and the slot has not been changed since, the upload is skipped. Enable **Force upload** to upload it anyway.

## Common issues

### Macros not showing as running

Companion is not always able to detect that a macro has been run. This happens when the macro has zero length.
You can resolve this by giving the macro a pause/sleep of 1 frame.

### Diagnosing connection issues

The most common cause of Companion not being able to connect to your ATEM is misconfiguration of the networking. Due to how the discovery protocol works, it will see ATEMs that you may not be able to connect to.  
A good way to rule out Companion as being at fault, is to disconnect the USB to your ATEM, and use the ATEM software. If that is unable to connect then it is most likely a network configuration issue.

To be able to connect to your ATEM, both the ATEM and your Companion machine must be connected to the same network (ideally cabled, but wifi should work). They must also be of the same IP address range. For example, your network could be `192.168.0.x`, where each machine has a different number instead of the `x`. In most cases the subnet mask should be 255.255.255.0, unless your network is setup to use something else.

### Multiview window numbers in quad layouts

ATEM addresses a full-grid multiviewer as an underlying 4×4 grid even when the selected layout combines four cells into one large quadrant. The **Multiviewer: Change window source** action therefore keeps using the underlying grid window number; it does not renumber the four visible quadrants as windows 1–4.

For a four-quadrant (2×2) layout, set the source on the top-left cell of each quadrant:

| Visible quadrant | Window number |
| ---------------- | ------------- |
| Top left         | 1             |
| Top right        | 3             |
| Bottom left      | 9             |
| Bottom right     | 11            |

Changing window 2 or 10 in that layout does not address a separate visible quadrant; those cells are part of the large quadrant beginning at window 1 or 9. The exact visible arrangement still follows the layout configured on the ATEM.

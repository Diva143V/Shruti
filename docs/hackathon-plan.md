# Five-day team plan

| Day | Member 1 — website | Member 2 — speech backend | Member 3 — debate and integration |
| --- | --- | --- | --- |
| 1 | Run starter and refine debate screen | Test Saaras and Bulbul independently | Test live text replies and review first book |
| 2 | Microphone PCM capture and audio player | WebSocket gateway and manual turn boundaries | Ground replies in reviewed passages |
| 3 | Wire captions and interruption controls | Connect STT → dialogue → TTS with cancellation | End-to-end integration and short recap |
| 4 | Responsive and accessibility fixes | Reconnection and timeout handling | Test argument quality and prepare deployment |
| 5 | Rehearse browser demo | Verify microphone and provider quota | Freeze features, record demo, submit |

Aim for a complete spoken conversation by the end of day 3. Keep typed input available if microphone or speech services fail.

## Credits

Each member has 1,000 Sarvam credits, giving the team 3,000 credits across three accounts. Keep the budgets per account until hackathon organizers confirm any pooling rules. Use individual keys locally and select one account for the final deployed demo.

Suggested allocation per person is 600 credits for development, 250 for integration and rehearsal, and 150 held for the final demo. These are planning allocations in the supplied credit units. Check actual deductions in the Sarvam dashboard before estimating minutes or token capacity. Demo mode is the default, live replies have a 300-token output cap, and the API makes one provider request per submitted turn.

## Integration agreements

The shared types live in packages/shared/src/index.ts. The typed endpoint accepts a book ID and an alternating message history ending with the reader's message. Voice work should reuse the debate adapter, and define shared WebSocket event types before both members implement them.

Use the architecture plan's turn and reply IDs for interruption. Review book evidence and support for citations before presenting the agent as grounded in full book passages. Each member should verify their changed code with npm run build before merging.

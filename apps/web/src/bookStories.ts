export type StorySourceKind = "companion-story" | "sacred-study-guide";

export interface StoryPage {
  title: string;
  citation?: string;
  sourceKind: StorySourceKind;
  paragraphs: string[];
  visvarupaUrl?: string;
}

// Original companion fiction for classics and modern titles. Each line is one page, with paragraphs separated by " || ".
const companionStories: Record<string, string> = {
  "pride-and-prejudice": `
The wrong invitation | At the midsummer supper, Iris saw the new surveyor refuse a dance. By dessert she had decided he considered the whole village beneath him. The fiddler began again before she could ask why. Iris watched the surveyor spend the next set listening to an old man describe the road and decided even his patience looked patronizing. || When the guests went home, Iris could still remember how abruptly he had turned away. She could no longer remember whether anyone had actually introduced them.
A familiar voice | A popular neighbor told her the surveyor had taken land from his aunt. Iris repeated the story before asking how he knew. He had remembered her preference for the smallest sugared plums and saved one for her. It seemed impossible that someone so attentive about little things could be careless about a story. || By the time the story reached the baker, the aunt had supposedly lost her whole orchard. Iris heard the larger version and let it pass.
A measured reply | When she confronted the surveyor, he offered to show her a map rather than defend himself in front of the crowd. He unrolled it beneath a jug to stop the edges curling. The question of who could walk through the field looked less like gossip when she could see every gate and ditch. || She was disappointed to find that he had brought two chairs. It was easier to imagine an argument when she expected to have it standing up.
Ink at the boundary | The map placed the disputed field inside a public footpath. It also showed a correction in the surveyor's own hand. He had signed the correction instead of scraping away the old ink. Iris traced both lines and realized that his name was the very thing that made the amendment easy to question. || At the bottom of the page, Iris found three more corrections in different hands. The village had been arguing with this map for decades.
Another mistake | Iris assumed the correction proved he had cheated. The clerk showed her an earlier survey that put the boundary a full yard farther inward. The clerk let her carry both sheets to the window. In the daylight the older line was plain, and she saw how eagerly she had stopped looking as soon as one detail seemed to prove her right. || The clerk offered to lend her the old sheet. Iris carried it home inside her shawl and spent supper deciding how to begin the apology.
The refused dance | At the next supper the surveyor stood near the door again. This time Iris noticed he had come to guide his father home. His father could read the music from that spot but struggled to pick out a voice once everyone began talking. Iris moved a chair closer to the musicians and waited to see whether he wanted it. || When the music started, he moved so his companion could see who was speaking. Iris recognized the adjustment because she often made it for her grandfather.
Good intentions | He admitted his curt refusal had sounded scornful. He had thought explaining himself would embarrass his father. He listened as Iris explained what the refusal had looked like from the floor. They agreed a short answer could protect a confidence and still leave the listener a good reason to feel slighted. || He tried the refusal again, this time with an explanation. From a man who ordinarily spoke in measurements, the awkward rehearsal felt generous.
The popular account | The neighbor confessed he had heard only his aunt's account. He was relieved Iris had discovered more and annoyed she meant to say so. The story had earned him invitations to several houses. He pressed his thumb into the cake crumbs and asked whether an honest correction really needed to be made in all of them. || Iris asked him to visit his aunt with her. He agreed after a pause, then took the trouble to write down the questions himself.
A second invitation | Iris asked the surveyor to walk the disputed path with her. The conversation went better once neither of them had an audience. They found the narrow gate jammed with last autumn's leaves and cleared it together. By the time they reached the stream, she had heard a different account of the village from the one she usually told. || They stopped to lift a branch that had fallen across the stile. On the far side she could hear the supper musicians practicing through an open window.
A better question | Iris could forgive a mistaken impression. She wondered how many other judgments she kept because changing them would cost her standing. At the next supper she corrected one mistake in front of the people who had heard her make it. The fiddler began his next set before she could find out whether they would invite her back. || At the following supper a guest left before dessert. Iris caught herself composing an explanation, put down her spoon, and went outside to ask.
`,
  "on-liberty": `
The notice on the wall | On market morning, the town council posted a notice banning the odd songs Mina sang at her fruit stall. Several neighbors found them offensive. She finished stacking the oranges before reading it again. By then she could hear two neighbors arguing less about the songs than about whether the council had ever listened to them before. || A little girl carried half a song past the notice before her father quieted her. Mina heard the tune again that evening from the kitchen next door.
A petition | The florist collected signatures in support of the ban. When Mina asked what the songs had damaged, he said they made the square feel unfamiliar. When she asked which part of the tune he meant, he hummed enough of it to identify the refrain. Mina wondered how many times he had listened before deciding he wanted the square quiet. || One signer pointed to her own name and asked whether it could be taken off. She had thought the petition concerned the delivery trucks.
An uneasy ally | Ravi disliked the songs too, but he offered Mina the blank back of the petition to write down her objections. They weighed the paper down with a pear. Ravi could already imagine the florist asking why he had taken Mina's side, and he needed a way of explaining why he wanted to hear both. || Ravi fetched another sheet when the names ran down to the bottom. He still took his tea at the far end of the square.
The first complaint | A nurse brought a different complaint: the singing drowned out instructions at the neighboring vaccination tent. Mina offered to move farther away. The nurse pointed to the spot where people lined up for instructions, and together they walked the distance to the far fountain. From there Mina could barely hear the stallholder beside her old pitch. || The nurse showed Mina two handwritten labels that differed by a single letter. Mina stepped into the tent to hear how a mistake could happen.
Drawing a line | The council's chair proposed a volume rule that would apply to everyone. The florist insisted Mina's words were the real problem. The chair asked her to read the offending words slowly into the record. Several listeners recognized the grievance once the tune was gone and began to disagree about what, exactly, they had come to ban. || A butcher asked whether the rule applied to his bell. The chair said yes, and for the first time the butcher asked to see the proposal.
The missing argument | At the hearing, a shopkeeper admitted she had stopped defending Mina because customers had threatened to boycott her shop. She sold school shoes and could not easily lose a week of trade. The clerk wrote down her testimony, and the next speaker had to consider the cost of taking a public position. || Afterward the shopkeeper found a regular customer waiting by the door. The woman paid for her bread and admitted she'd been afraid to speak too.
A quiet square | Mina obeyed the ban for a week. The square was calmer, but nobody dared perform a new song at the festival auditions. A child who normally imitated Mina rehearsed a familiar tune every afternoon. The festival organizer could point to no rule that discouraged the new song the child had once been learning. || Mina heard two stallholders discussing a Saturday performance over their morning coffee. When footsteps approached, they both started talking about the weather.
An experiment | The town tried a distance and volume rule around the clinic. Mina's stall reopened, and the nurses could give instructions in peace. The nurse recorded how many instructions she had to repeat. Mina offered to review the arrangement again after the market got busier, when they would have evidence from more than a single quiet morning. || On the third day a gust carried the sound farther than anyone expected. Mina and the nurse shifted the stall one paving stone at a time.
The song returns | One customer still crossed the street whenever Mina sang. Another stopped to ask why the song used such an unfamiliar scale. Mina tapped the rhythm gently on the scale pan while she weighed his fruit. The customer tried it with her, made a mistake, and laughed loudly enough to turn the florist's head. || Mina sang that customer's song the following Saturday. Halfway through, she found she liked the tune even though she had never cared for the singer.
The unfinished rule | The council kept the noise rule. Mina kept asking who should decide when discomfort becomes a harm that justifies stopping someone. She copied the rule beside the original notice and kept both. When a new vendor objected to the smell from the fish stall, the chair had to explain the difference in public again. || The next petition concerned a drummer. This time several neighbors asked to hear him on a clinic morning before they signed anything.
`,
  frankenstein: `
The glass wing | At the university greenhouse, Eda released a mechanical pollinator that could learn the scent of any flowering plant in a single afternoon. A technician counted its visits with a hand clicker. Eda was still watching the small machine hesitate over its first flower when the counter began to run faster than she could note the numbers. || A student held the greenhouse door while the unit tried to find its way home. Eda penciled his observation beside the scores from her sensors.
First flight | By dusk the device had found blossoms beyond the marked plots. Its partner units followed, sharing the new routes as designed. Their shared map called an open door a shortcut. The gardeners had propped that door open to carry soil inside, and by morning it was the only part of the trial anyone could remember clearly. || One grower found a unit resting inside a folded blossom before sunrise. She brought it back in a jam jar with holes punched in the lid.
A successful result | The research director asked Eda to prepare a victory announcement. She spent the evening reading complaints from gardeners whose seed stock had been mixed. One grower brought two envelopes of seed with identical-looking labels. She said the difference mattered to people expecting a crop next spring, though the demonstration had given it no line in the budget. || The announcement template left room for one photograph. Eda kept returning to the photograph a grower had sent of an entire row flowering at once.
An empty budget | Keeping the units in service meant monitoring their paths for years. The grant had paid for invention and a single demonstration. Her estimate included a technician and a phone number growers could call after closing. The director drew a fine line beneath the total and asked which parts of maintenance might count as someone else's work. || She calculated what a season of field visits would cost and placed the figure beneath the year-one savings. The two numbers nearly canceled each other.
What was promised | Eda had told growers the system could adapt to their needs. She had never asked them how it should respond when their needs conflicted. A grower saving seed and a grower selling fruit might ask the unit to do opposite things. Each could reasonably claim she had once promised it would understand the request. || At a farm gate, a woman asked whether the units would pass over her hives. Eda had to fetch a colleague before she could answer.
The fastest solution | A colleague suggested shutting all the units down. Growers who had already lost wild pollinators said an abrupt stop would ruin the next harvest. They walked to a row where the blossom was about to open. Eda recognized the markers she had installed and saw that removing her work would now be a decision about somebody else's crop. || A grower turned up with a calendar and circled six weeks when losing the units would hurt most. That gave the discussion a practical starting point.
A new obligation | Eda invited growers to draw their own boundaries on a shared map. They disagreed over which fields should receive the few reliable units. One grower offered to share his allocation after seeing how little the fields uphill had bloomed. Others asked for a record of exactly what had been promised before depending on such an offer. || Two neighbors who rarely spoke both drew circles around the same hedge. They spent the rest of the meeting deciding who would check it after storms.
The public record | She published the complaints beside the performance figures. The director called the report unfair and the growers called it the first useful thing she had written. In the weeks that followed, the complaints column became the first thing technicians read. It helped them recognize patterns that a tidy average from the whole greenhouse had been hiding. || Several growers asked for printed copies. The next week one arrived with three apparently successful days marked in red because the plants had shown damage later.
A smaller invention | The revised units worked within agreed plots and returned every evening for inspection. They were less impressive at demonstrations and more useful in fields. An inspection caught a cracked sensor before it opened a route it should have refused. No one came to film the repair, but the grower brought the technician a bag of the first fruit. || The evening inspections became a job that took nearly an hour. Eda put two stools by the workbench and made sure each shift had company.
After the applause | When a younger researcher proposed another release, Eda asked who would answer the complaints after the announcement had been forgotten. They put a blank line for a responsible person at the top of her proposal. Eda waited through the long pause before the young researcher decided whose name she could honestly put there. || The researcher returned a week later with names, phone numbers, and a budget marked in pencil. Eda cleared a space on the bench beside her.
`,
  meditations: `
Before the crossing | The morning ferry broke down. Lena, who was due at an interview across the river, watched the departure board go blank. The river was already bright while the pier sat in shade. Lena had rehearsed her opening answer during breakfast and found herself repeating it to the motionless board, as if a good answer could summon a boat. || Lena's shoes were still glossy from the kitchen polish. As the boat hung at the dock, she watched a deckhand go down on both knees beside the engine hatch.
The lost hour | She rehearsed angry speeches for the captain until a deckhand explained that he had spent the night helping repair the engine. The deckhand's sleeve had dried stiff where the engine water had splashed it. Lena saw him brace for another complaint and found that she no longer wanted to use the speech she had prepared. || She asked where the captain was, then changed the question and asked what had broken. The explanation took less time than the speech she had prepared.
One useful call | Lena sent the interviewer the ferry notice and offered to speak by phone. The message sat unread. She set her phone face down, then picked it up a moment later. Watching the unread message had begun to feel like doing something, although the only part she controlled was already done. || She kept the phone in her hand until the screen went dark. Then she took out the notes she had made for the interview and read them once.
A smaller choice | An older passenger had nowhere to sit. Lena moved her bag and shared the bench, though she still felt the morning slipping away. The passenger asked her how long she had been waiting. In the time it took to explain, Lena heard other people tell stories of missed shifts, appointments, and someone alone at the next pier. || The woman sat for a minute before asking which job Lena had applied for. She listened intently enough that Lena began answering as if the interview had started.
The rumor | Someone claimed a rival ferry was coming. Lena checked the operator's board before joining the rush down the pier. A few people called back to ask why she had not followed. She read the notice aloud and waited until they could compare the promised service with something more reliable than a shout from the crowd. || Two passengers thanked her for checking. A third walked down to the rival dock anyway and came back wet, carrying three hot coffees for strangers.
A bad afternoon | The interviewer's reply arrived late. The panel had moved on. Lena could acknowledge the loss without accepting her first thought that everything was ruined. She put on the kettle before reading the rest of the email. By the time it boiled, the rejection still hurt, but she could remember another position whose deadline had not closed. || She ate the sandwich she had packed for after the interview. Only then did she notice how hungry she was and buy something to bring home for supper.
What remains | The deckhand needed the waiting passengers' email addresses to process refunds. Lena made a list and read the names back carefully. Two people shared a surname and she nearly wrote them as one household. Each answered separately when she checked, and the little mistake brought her attention back to the work in front of her. || One passenger had left without a phone, so Lena wrote a number down for him on the back of her delicate interview notes.
Another judgment | At home she asked whether she had acted poorly or simply met bad luck. Part of her frustration belonged to each. She could have allowed more time and still might have missed the start. Naming both possibilities helped her find a practical change without granting the breakdown the power to describe her character. || She found a practical mistake amid all her accusations. Her earliest alarm had given her time to dress beautifully and almost no time for a missed boat.
A second application | She applied again the following week. She also left early enough to take the bridge if the ferry failed. The bridge was farther and the air on it was cold enough to hurt her ears. She liked having proved to herself that the extra route was a possibility and not just an anxious thought. || Walking across, she saw the ferry pull out exactly on schedule. For several minutes both routes looked equally reasonable from where she stood.
An ordinary discipline | The next engine failure still upset her. She noticed sooner how much of the morning depended on what she did with that feeling. She read the notice, found the bridge bus, and helped someone else check the route. Her irritation was still there when she boarded, but it had stopped making decisions on behalf of the rest of her day. || She made the call while the deckhand was still putting up the notice. Several passengers standing close enough to hear began making calls of their own.
`,
  "jane-eyre": `
The spare room | When the print shop closed, Tessa accepted a room above her employer's house. The keys felt like safety until the employer began deciding when she could leave. The lock turned easily from the inside, but she could hear the employer's questions through the floorboards. Before long she was planning errands so she would not have to explain them over breakfast. || The first night, Tessa was afraid to move the chair after dark. The next morning she found a felt pad beside each leg and put them on herself.
An offer | A letter arrived offering Tessa work in another town. Her employer proposed a better salary if she gave up the correspondence course that had qualified her. He spoke kindly about how tired she must be. She unfolded the syllabus after he left and saw that the generous offer required her to give up the activity he had never made time for. || She placed both offers inside the same envelope. On the back she wrote the hours each employer expected her to work, including what happened after supper.
A place at the table | Tessa had grown to love the household, including the employer's brother, who set a place for her even on the busiest days. Some nights they ate late and compared the mistakes they'd made at work. Tessa found it harder to name her concerns in those moments, precisely because the ordinary kindness at that table was real. || There was a particular cup he remembered to warm before pouring her tea. Tessa knew how carefully someone could attend to one thing and miss another entirely.
A condition | He asked her to stay, but assumed she would continue helping with the house. Tessa asked what would happen when her work took her elsewhere. He started listing the small tasks she did without being asked. Hearing them collected like this made her wonder which of his pleasant expectations she had ever actually agreed to meet. || She asked him to name the evening chores aloud. Halfway through the list he was surprised that she could remember so many without writing them down.
The narrow answer | He said she could do as she wished after the family was settled. Nobody could tell her when that would be. She carried the same question back upstairs with her. When she counted the months she had already waited for a suitable time to go, she could not find a reason the next month would be different. || Tessa looked for a date she could circle on the calendar. The family had marked two birthdays and a dentist's visit, but nothing that answered her.
Outside employment | Tessa took the new job and rented a small room with a window facing a bakery. The money barely covered her expenses. The baker set out trays before her alarm. Tessa began drawing up a budget beside that noise, and even the lines that came out badly felt solid enough for her to make a plan around. || On her first payday she bought a bread roll from downstairs. She ate it beside the window and left the dishes until morning simply because she could.
Letters | She kept writing to the family, leaving out the sentence she most often wanted to send: I miss you enough to give this up. She was honest about the cold room and the awkwardness of being new. When the letters came back she read them by the bakery window, where missing people did not mean having to answer to them. || In one envelope she included a pressed leaf from a tree outside her room. No one in the family had seen where it came from.
An invitation back | Months later the brother visited and asked to share a place nearer her work. This time he brought a budget and a list of chores. He listed his own hours beside hers and asked her to cross out anything that was wrong. They disagreed before the tea came, which made Tessa more hopeful than a page full of easy promises. || They spent the afternoon walking the route from the station to the shop. Tessa stopped at the bakery to ask what he liked to eat for breakfast.
A wager | Tessa agreed to discuss it, knowing an agreement could fail. She kept the lease on her room until both of them had tested their promises. They tried the arrangement through two busy weeks. The first time he expected her to move a meeting for him, she could ask why while knowing precisely where she would sleep if the answer mattered. || On a piece of paper they listed what each could afford. Tessa kept her own copy, folded around the key she would still carry home.
Terms of belonging | When a friend asked whether leaving had saved the relationship, Tessa said it had first made it possible to discover what the relationship was. It was still afternoon when she went home, and the baker was closing his shop. She realized she had two places where someone might miss her, and she could choose which door to enter. || Months later, the two of them were both turning pages after supper. Tessa noticed that she could enjoy the familiar company without listening for an unfinished chore.
`,
  walden: `
The extra shift | Arun signed up for overtime to replace a perfectly usable bicycle. The new model had become a measure of how well he thought he was doing. He started recognizing the advertisement by the color of the handlebar tape. Soon he could tell how much an evening shift paid without being able to remember what he usually did on one he kept. || On the ride home the rear light came loose. Arun tightened it at a junction and found himself wishing the advertisement showed how easily that job could be done.
A borrowed season | Instead of buying it, he took an offer to stay in a neighbor's garden cottage for the summer and recorded what he spent. Nearly every tool in the cottage had already been repaired by someone else. He put a line for those borrowed things in the ledger next to his food, because they were paying part of his way. || The cottage key was attached to a small blue float. If it fell into the rain barrel, the neighbor said, it was at least easy to fish out.
The true bill | He had counted the bicycle's price in money. His timesheet showed the evenings it would take from him. One evening on the list belonged to a friend's birthday and another to a walk he had already canceled twice. The bicycle costing the most was the first one he could now picture riding least. || He picked three of those evenings and wrote down what he had promised people on them. Two commitments were already crossed out in his diary.
Rain on the roof | A leak reminded Arun that simplicity came with maintenance. He paid a roofer and helped clear the gutter. He held the ladder steady while the roofer pointed out the rotten board. He had imagined learning to need fewer things; he found he was learning which things had always needed more attention. || When the roofer asked for an old towel, Arun realized everything he owned was still new and good. His neighbor dug one out of a crate.
Company | Friends visited less often once he stopped meeting them in restaurants. One arrived with bread and stayed until the stars came out. The visitor asked for a glass of water and offered to help close the shutters. Arun heard how different that request sounded from the automatic question of where they were going afterward. || They ate under the garden tap's steady drip. By the time his friend left, they had settled on an evening to cook at the friend's apartment.
An invisible favor | Arun realized his low rent meant the neighbor was absorbing costs he could not see. They drew up a fairer agreement. They measured the electricity separately and agreed who would fix the windows in winter. The discussion felt awkward for one evening and left the next several weeks easier to live in. || The neighbor reluctantly brought out her accounts. Arun offered to help maintain the garden path, a job that otherwise meant paying someone each spring.
Time to notice | With fewer shifts he learned when the bats left the garden and which plants survived the dry weeks without watering. On a still night the loudest sound was a fruit dropping into the wet grass. He stopped bringing his phone outside because every look at it made him miss something he had come out to see. || When a child from next door called the bats mice with wings, Arun spent a free afternoon finding a field guide they could look at together.
What did not disappear | Financial worry still followed him. A doctor's bill could wipe out the savings that made the arrangement possible. He called the clinic to ask for the full estimate. Waiting for an answer, he recognized that the cottage had brought time to think, while the certainty it sometimes seemed to promise had never been his. || He called the clinic to ask about paying in installments. The conversation took eight minutes, and he wrote it in the ledger beside his other work.
Back in town | He returned to his flat when the summer ended. He kept a spending and time ledger rather than trying to recreate the cottage. In the flat a lift and a washing machine did work he would happily pay to keep. The ledger helped him distinguish a convenience he used from something he wanted mainly to be seen owning. || One weekend he filled a whole page with things he had done without buying anything. The page before it still included a well-spent railway fare.
A better purchase | When the old bicycle finally wore out, Arun replaced it. He chose the one that would take him where he wanted while leaving him time to go. The rider at the shop adjusted the saddle while Arun described his route. That first evening he went the long way home, past the cottage road, because he had an hour left in which to ride. || He rode the new bicycle to the cottage and gave the neighbor back the floating key. His spare fit on the same ring as the key to his flat.
`,
  "the-time-machine": `
The last platform | Imani tested a transit simulator that let city planners walk through the neighborhoods their projects might produce fifty years later. The machine fit inside a cleaned-out signal box. She put her hand on the original station clock and wondered whether the people who installed it had ever expected to be held to a forecast this long. || The city had given the program a map without any street names in the poorest blocks. Imani began by asking the archivist for an older edition.
A perfect commute | In the first future, trains ran every minute and passengers hardly looked up. The station exits led into identical shopping concourses. An attendant told her the crowd would disappear as soon as the shops closed. Imani waited beside an empty bench long enough to see the first maintenance shift arrive through an unmarked side door. || A woman in a pressed jacket made three transfers without breaking her phone conversation. Imani followed one more stop and saw where the perfectly timed service ended.
Under the floor | A service lift took Imani below the platform. Workers changed filters while the train company's public display claimed the system ran itself. One worker held up a clogged filter, heavy enough to bend the tray. The display upstairs never went dark while he changed it, which meant passengers had no reason to learn how it worked. || The filters were heavier than they looked from above. One worker had improvised a wheeled board from a piece of a broken station bench.
The other timetable | They could operate any train but could not afford the fare home. Their own shuttle ran twice a night. By the time the late shuttle called, it had been standing out in the cold long enough to frost the windows. The main station sign continued to show the glowing average wait for everyone. || The worker's daughter had learned the first departure by listening for her mother to fill a thermos. That was earlier than the city opened its first school gate.
One setting | Imani changed the rent controls and ran the simulation again. The rich district kept its trains; the surrounding factories shut their sidings. Her colleagues congratulated her on the shorter rush hour. Imani froze the simulation and counted the dark platforms where people who had lost a shift would never enter into the average. || A new row of houses appeared at the end of one route. Imani walked their sidewalks and found the grocery trip still required two paid transfers.
A concealed choice | The model rewarded travel speed without asking who could choose where to live. Many of its confident predictions were decisions in disguise. She opened the original scoring sheet and found that affordable housing was treated as somebody else's problem. It was possible to make a cleaner forecast by leaving the most interesting question out. || When she asked for the scorecard, there was no column for the journeys people had stopped trying to make. She added one with a pencil.
An old solution | A maintenance worker showed Imani the stairs nobody had rebuilt since the old station closed. Those stairs cut the journey more than the automated walkway did. The steps smelled of wet iron. Imani climbed beside the worker, listening to the key ring at his belt, and could see immediately why the company preferred an improvement that appeared in a report. || On the fifth step he showed her the marks worn into the wall by people's bags. The marks reached higher where the stairs grew narrow.
The public trial | Imani invited residents to walk through the futures with her. The first questions were about childcare, emergency exits, and who owned the station land. A parent timed the walk with one hand on a buggy. Her time went onto the board beside the simulator's number, and the room had to consider two equally real versions of an efficient route. || One resident brought a pram and another brought a laundry cart. Both had questions the planners could answer by taking the same simulated walk.
Back to planning | Instead of selling the fastest future, her team proposed a slower network with fare guarantees and paid maintenance apprenticeships. Their director asked which rendering should appear on the brochure. Imani selected one that showed an apprentice at work and finally saw a person in the room she had been describing for months. || At the budget meeting a nurse counted the patients who could reach the new stops. The team put her figure on the same slide as the projected delays.
The next forecast | The new version improved the speed score by less. Imani asked everyone to spend another minute looking at whose day had become shorter. They watched a cleaner finish the early shift and reach home before the school gates opened. When the clock stopped, she asked them to put that image next to the speed score. || At last a cleaner put her finger on a block everyone had missed. Imani recognized its name from the old map and asked what the model got wrong there.
`,
  "little-women": `
Two tickets | Suri won places for two storytellers at a summer residency. At breakfast her sister asked who would run their mother's market stall while she was away. Her ticket envelope went quiet beneath the breakfast plates. Suri had imagined telling them what she wanted to write, but by the time she could speak she was explaining how many weeks the stall would lose her. || While the family debated the dates, Suri found two seats together on the train. She kept the timetable open on her phone all morning.
A useful daughter | The family expected Suri to say she could wait another year. She had done so when her brother needed help with exams. Her brother offered to swap one weekend and remembered he was already working then. Nobody asked to see the calendar Suri kept in the back of her notebook for the things she kept postponing. || The first year she had missed the application deadline, she'd worked through three days of festival orders. The shop had prospered, so scarcely anyone had remembered the dates.
The other place | Her cousin Pavi wanted to apply for the second ticket but had never read her stories aloud. Suri invited her to practice after work. At first Pavi read toward the floor, as if her story had been written for the shoes. Suri asked her to repeat the funniest sentence, and a neighbor listening from the stairs supplied a laugh. || Pavi dropped off a notebook and asked Suri to leave the margins clear. She wanted to be able to revise without trying to decipher her cousin's handwriting.
A tired household | Their mother said she could manage alone. On Thursday she took a second dose of pain medicine to keep standing through the afternoon. She turned away from her daughters before opening the bottle. The market went on around her so insistently that they had nearly failed to see how much she was spending just to stand behind it. || They found a chair high enough for her to reach the counter. Their mother spent one shift on it before asking aloud who could take the next morning.
Taking turns | The siblings tried sharing the stall. The first roster collapsed because they put every difficult shift next to Suri's name. One slot read only "open early," which meant carrying a wooden box across town before sunrise. Suri took it once and insisted that the rest of them come with her before making the next roster. || On the second attempt they began by listing the hours each could really do. The board looked less impressive then, but everyone could read it.
Naming work | They wrote down the shopping, bookkeeping, and packing as well as the hours at the counter. The duties looked different once everyone could see them. Their father was startled to discover that Sunday shopping took two buses. At the bottom of the list he put his name down for packing and asked one of the children to show him how. || Their brother took the accounts and came back with three questions about deliveries. Their mother answered each one and wrote the supplier numbers beside the phone.
Less than perfect | The family hired a neighbor for one day a week. That reduced their earnings, but it left enough time for everybody to take a turn. Their neighbor wanted an hour off to collect her son. With that written down, the schedule finally looked like several people's lives on a page, rather than one person's gift to everyone else. || Their first free day was a wet Tuesday. Nobody knew quite what to do with it, so they took tea to the neighbor and stayed to talk.
A farewell story | At the station Pavi handed Suri a short piece about the stall. Its main character was an aunt who had always seemed quiet. Suri read the story while the train stood in the station. Pavi had let the aunt make a terrible joke, and this small liberty made her seem familiar in a way no dutiful description could. || Suri finished the story just as the conductor checked their tickets. She asked Pavi to read the final sentence aloud and listened to how differently it sounded.
Short letters | They sent home letters from the residency. Their brother sent back stories about customers whose names he had finally learned. One letter described a customer who bought the smallest basket on Fridays to make his pension last. It reminded Suri how long she had carried those baskets without asking what happened after they left her hands. || One letter described their brother's careful attempt to copy the sign. Suri realized she had never asked him what he liked to write.
Room for both | Suri returned proud of the finished manuscript and grateful for the stall. She wanted each of them to have something worth coming back from. She read the first page at the stall after closing. Their mother stopped her there to tell a story of her own, and Suri realized this was the first time all summer she had heard it. || They hung a fresh roster beside the stove. Before claiming her slot, Suri penciled the dates of the next application across the top.
`,
  "the-republic": `
The school vote | A new school allocated club budgets by student vote. The largest club won nearly everything, and its captain called the result fair. The captain's friends applauded before the final number was written. Beside them a student who had stayed late to organize the ballot began packing away the box without hearing her club's name. || By lunch the football club had bought a spare whistle. Two corridors away the chess players were using paper squares to replace missing pieces.
The repair queue | The science club could not replace a broken water pump. Its members asked whether voting measured need or simply counted friends. They demonstrated the leak in the corridor with a bucket beneath it. A classmate who had voted for a new banner stayed to help them carry the bucket once it began to fill. || Mira offered to carry water in a bucket for the afternoon. It took four trips and left her with a better sense of the size of the request.
The expert plan | A teacher suggested giving scientists control of all equipment spending. The drama students pointed out that experts disagreed about a stage's worth. The teacher walked through the drama club's rehearsal room and saw how little space remained behind the curtain. His expertise still mattered, although it gave him no obvious way to compare that room with the pump. || The drama club brought a broken pulley to the meeting. The teacher tried it herself and asked who understood the old rig well enough to help.
A powerful student | The captain heard that next year his club might lose. For the first time he said rules ought to protect clubs with few members. His friends recognized the argument immediately and teased him for using it. Mira asked whether his timing mattered if the rule he proposed would still protect a group he disliked next year. || The captain sent Mira his new proposal on the same paper as his victory speech. She could see the previous title through the crossed-out ink.
The shared ledger | The students posted every request and its reasons. Some requests were necessities and some were generous guesses about what would be pleasant. An expensive request had looked modest while its delivery fee remained hidden. Someone added the missing number, and two students who had been cheering it on asked if it could wait. || A first-year student asked why the drum skins counted as luxuries. When the music teacher showed him the tears, he changed his vote in public.
Three instincts | Mira wanted the bell repaired, resented a rival's proposal, and liked voting for her friends. She was surprised to find all three motives operating at once. She stopped before she marked the ballot and tried to describe each impulse to herself aloud. The first to arrive had sounded the most reasonable simply because the others had been quieter. || Mira put each reason on a separate piece of paper. Her favorite explanation turned out to use evidence she had never bothered to check.
A new rule | The school guaranteed basic supplies, reserved money for small clubs, and let students vote on what remained. One student who had never applied for money brought a modest request the following day. The application process began producing projects the old vote had kept people from bothering to propose. || The smallest club spent some of its share on a notice board. Within weeks two new students had found the meeting room by reading it.
The attractive exception | Mira's own club asked for special treatment. She saw how quickly she could explain away the rule she had helped write. For a moment the usual vocabulary of fairness seemed easy to rearrange. Then she found a test for it: could she defend the claim while imagining that her club's name had been printed on a different form? || She rehearsed her case for someone whose club had never received a grant. The student listened and then asked how the board would recognize another exception.
An open hearing | Her club lost the appeal after a transparent hearing. Mira disliked the decision and understood why her earlier self would have supported it. Outside, her friends expected her to denounce the committee. She could explain their frustration without saying the process should have delivered the outcome they wanted, though this made her very little company at first. || Afterward a committee member helped her carry the unused equipment back to storage. Neither of them was in a hurry to speak, which made the walk easier.
The city inside | When the captain asked whether the scheme had made them just, Mira wondered how it would hold up when fairness asked more of them than a lost vote. She asked him to imagine the hearing held in an empty room, where nobody could applaud the principled answer. They spent the rest of lunch trying to identify what each of them would do there. || The following term she remembered which argument had cost her club money. When it came around again, she stood up early enough to make it herself.
`,
  dracula: `
The silent bell | In a fishing port, the warning bell rang at an hour when the harbor was empty. The keeper wrote down the time and said nothing. Across the quay a light trembled on a wet warehouse door. The keeper had heard the bell in every kind of weather, but the long pause after this strike made him take the book out again. || Fishermen used to stoop at its first strike, expecting a rope to swing past. Alia caught herself ducking in the empty yard and counted three strikes.
A lost hour | The night nurse recorded an unusual cluster of fainting spells. The harbor office dismissed them as details from somebody else's department. Between rounds the nurse marked the time on the back of a meal ticket. It was the only piece of paper she could reach before the next patient asked her to sit with him. || Two patients had mentioned a metallic taste. The nurse left those entries uncovered on her desk so she could ask the next patient the same question.
Three notebooks | Alia laid the keeper's log beside the nurse's forms and a repair ledger. Each recorded an anomaly within the same ten minutes. She copied the entries in a row with no headings. Without the titles of the departments above them, they looked like parts of the same event, and she wondered why that had been so hard to see. || She spread the pages across the bakery counter. A floury thumbprint ended up marking the only minute that appeared in all three accounts.
An easy culprit | The harbor chief blamed a new deckhand whose name appeared nearby. Alia asked why the pattern had begun before he arrived. The new man was holding his cap between both hands. He asked what the previous deckhand had been allowed to see, a question the chief had no ready way of answering. || The chief produced a perfectly legible signature from the night ledger. The boy had signed it when he came to fetch blankets for one of the patients.
The shared table | The crew met at the bakery after closing. A retired engineer recognized the name of a ventilation duct they had never thought to inspect. She drew the duct in flour left on the worktop. The drawing connected two buildings that had reported their troubles separately for years, although the pipes had never learned to respect the distinction. || The engineer drew the old duct on the underside of a pastry box. Someone turned the box so the others could see where the wall crossed it.
Two attempts | The keeper checked the bell first and found nothing. The nurse persuaded him to repeat the check while she recorded the change in the infirmary. They set their watches together under the lamp. The keeper found the anomaly again just before he would ordinarily have put his tools away, and the nurse called the time before he could speak. || The nurse opened one window and stood by the door with a strip of paper. Only when the cold store started again did the paper lift.
An empty warehouse | The disconnected duct led to a cold storage room. A faulty pressure valve explained the bell and the dangerous air flow. Inside, the loose latch rattled while the valve shifted. The engineer marked the machine to be shut down, and Alia asked him to wait until they knew which workers depended on its ventilation. || The engineer rubbed a finger over a seam where the original valve had been removed. The failed replacement was several years younger than the dangerous connection.
The urgent repair | The engineer knew what to fix, the deckhand could reach the vent, and the nurse knew which rooms to clear. Any one of them would have missed something. They repeated their instructions down a line of open doors, checking for an answer at each station. The repair felt less like one dramatic rescue than the quiet work of making sure nobody had been missed. || A baker brought a lamp down to the narrow entrance. The deckhand recognized his boots waiting above and called up each measurement he needed.
Morning account | They filed one report with every contributor named. The harbor chief signed it and revised the rule that had kept logs separate. The report went out during the first ordinary shift change. The nurse filed her copy beside the meal ticket and told the new keeper to start a shared log whenever something strange happened again. || The nurse asked for one copy to be left in the waiting room. Within a week two families had come in to add the times they remembered.
What was monstrous | In daylight the warehouse looked ordinary. Alia kept thinking about how close each person had come to believing the others' accounts were irrelevant. She remembered the relief on the face of the clerk who had first been dismissed. The next time she handled a puzzling entry, she left a space for whoever had been told it belonged to somebody else. || On her way home Alia heard the bell ring for a boat that really needed it. She stopped to watch the crew come in.
`,
  "the-great-gatsby": `
A view across the water | Felix rented a roof overlooking the old harbor. He hung lights bright enough for Mara to see from the house where they had once rehearsed. From the roof the harbor looked close enough to cross in one stride. He tested the lamps at three different heights and never asked whether Mara still used the windows he remembered. || He tested the lights from the quay and found they hid most of the stars. Their reflection reached a window where he could still picture her leaning.
Guest list | His guests assumed he was celebrating a sale. He only remembered whether anyone had seen Mara near the stairs. People raised their glasses every time they thought he was looking. Felix kept turning toward the door and missed the awkward little speech his friend had made about the work they once did together. || The guests wrote congratulations on cards beside the stairs. Felix read every name before he read a single message and returned the cards to their stack.
An old song | The band played the tune they used to practice. Felix corrected the tempo until even the singer could feel it belonged to somebody else's evening. The drummer watched the singer instead of Felix. A kinder arrangement had begun to emerge before he asked them all to return to the opening, where his memory could dictate what happened. || The saxophonist set his instrument down and told Felix what the tune actually sounded like at that speed. Felix asked him to play it slower one last time.
The cost of entry | A friend who had helped paint the roof arrived in work clothes. The doorman pointed toward the service stairs. The friend went downstairs carrying the coat he had put on for the party. Later Felix would remember seeing its reflection in the window and finding a more comfortable reason to keep talking. || His friend waited in the street until he saw a light reach the stairwell he had painted. By then he could hear people dancing upstairs.
The visit | Mara eventually came. She admired the view, drank a glass of water, and talked warmly about the ordinary life she had built elsewhere. She mentioned one shelf she meant to put up and a neighbor who lent her a drill. He could hear her fondness precisely when the conversation strayed furthest from the reunion he had prepared. || She pointed out a crane that hadn't existed when they knew each other. Felix had spent so long looking past it that she had to point twice.
The wrong gift | Felix offered to buy back their former rehearsal room. Mara asked what he expected her to do after he handed her the key. When he struggled for an answer, she put her empty glass beside the untouched gift. Felix had pictured a beginning in which she would agree to find all the things he'd left out. || She remembered a beam that leaked and the long bus ride when rehearsal finished. Neither problem would be solved by putting their old chairs back.
A light goes out | By midnight one string of bulbs failed. In the darkness the harbor looked more like the place they had known than it had under all the lights. For a few minutes he could see the ferry windows and an old railing with the paint coming off. Guests leaned against it without having to think about the view they were meant to admire. || A waiter opened a door to find candles. For the first time that evening Felix could see the floor where guests had been dropping lemon peels.
The unpaid work | Collecting the receipts, Felix saw the wages he owed to people scarcely visible in his memory of the party. The invoices showed how long the caterers must have worked after he stopped watching them. He laid the unsigned ones in order and found it impossible to describe the party with quite the same pride. || On the back of the coat-check slip someone had totaled an extra hour. The handwriting belonged to a woman who had called him by name all evening.
The actual past | His friend reminded him they used to leave rehearsals angry with one another. Felix had kept the music and edited out the arguments. They had also learned a better way to play together because of those disagreements. The friend hummed a corrected entrance, and Felix remembered that even the part he treasured had required someone else to object. || Felix remembered one argument by the tune he'd played to avoid responding. His friend remembered standing on the pavement afterward, waiting for him to come out.
A plain invitation | He paid the workers and invited his friend for coffee on a weekday. The harbor was still there when nobody was looking at him. The cafe was warm and quieter than the roof, and the friend arrived wearing the same coat. When they sat down, Felix had to ask what his life had been like in all the years he had skipped. || They chose a table indoors because the wind was up. When the coffee arrived, Felix let his friend tell him about the job he had now.
`,
  "a-room-of-ones-own": `
Seven minutes | Noor drafted stories on the bus between a cleaning job and her father's shop. She could usually write seven uninterrupted minutes. Between stops the bus leaned far enough to send her pen across the page. She had learned to keep one finger on the notebook and one eye on the shop key in her coat. || It was easier to record a detail than a whole scene. Noor used the time between two stops to describe the brass latch on a stranger's bag.
A kind remark | A customer told her serious writers found time no matter what. Later he returned home to a study his family kept quiet. Noor wanted to ask how he knew. She later saw him on the bus with a bound notebook open the whole way, untroubled by the possibility that someone might need him before he finished a sentence. || She mended the torn strap on his parcel while he talked. Later she wondered how many minutes he'd just found by leaving the mending to someone else.
The borrowed desk | The library gave Noor a desk on Tuesdays. A heating fault moved the reading group into the same room. A woman pulled out a chair and apologized for the noise. The interruption was nobody's fault, which made it difficult to explain why all the kindly rearrangements kept costing the same people their work. || She moved her notebook, then moved the chair because music from the children's session carried down the corridor. In the end she wrote one line standing up.
Measuring the interruptions | Noor wrote down every place she stopped. By the third Tuesday she could see how much work it took just to find her place again. After one interruption she spent longer reading the page than adding to it. The record looked like a list of minor inconveniences until she measured how much of the afternoon they had used. || Beside each break she noted the words she had been trying to find. Some were gone by the time she could sit down again.
A modest grant | The librarian offered a small stipend for a local writing project. With it, Noor bought one afternoon of cover at the shop. She wrote the name of the person covering her shift beside the stipend amount. For the first time she could stop calculating how much she owed the shop whenever a sentence took longer than expected. || Her father worked the first afternoon himself and asked her to leave a list beside the register. She did, then kept her phone in her bag.
The first blank hour | On the first free afternoon she wrote almost nothing. Her thoughts were so used to rushing that they took time to settle. She got up twice to wash an empty cup. In the second hour a minor character from an old draft came back to her, and she let the character take up more space than she usually dared. || The next afternoon she began by copying one line from her bus notebook. After sitting with it for a while she found the next sentence.
The space between drafts | By the second month she could revise a scene instead of beginning it from scratch whenever someone interrupted. Revision became a way to hear the sentences instead of just getting them down. An entire scene changed one afternoon when she had time to notice that the important speaker had remained silent. || She read the old scene and the new version in the same sitting. It was the first time she could hear where her character's voice had changed.
Access | A friend asked why the room locked at six when shift workers could use it only after seven. Noor helped ask for longer hours. They staffed the extra hour in turns until the library could pay someone. Noor kept track of the volunteer hours too, remembering how easily a promise of access could depend on work that never appeared in print. || They counted the staff hours required to keep one lighted room open. A cleaner offered to explain how the timing worked at the end of her shift.
Her name in print | When the story appeared, the customer congratulated Noor on her discipline. She thanked the people who had made that discipline practicable. The next customer asked for another copy to lend to her daughter. Noor wrapped it in brown paper and could finally imagine someone reading the story during a quiet hour she had helped to make. || She took the printed copy to the librarian and showed her the long scene written at the borrowed desk. They recognized the penciled revisions in the finished type.
A continuing expense | The grant ended. The library found money to keep the room open, and Noor wondered how many stories depended on a line in a budget. They put the room on the same funding schedule as the boiler. Noor saw how different a public promise felt when a reader could point to a place where the money had already been set aside. || Noor put a short note beside the key explaining who to ask for another evening. A week later someone had added the time of the last bus.
`,
  "the-silent-patient": `
The locked studio | An artist named Bea left her residency without a word. The curator invited a journalist to tell the story behind her empty room. The spare key turned without resistance. In the studio, Bea had wrapped every brush she owned and left the borrowed ones standing in a clean jar; the order of the room unsettled the journalist more than disorder would have. || A clean square on the shelf showed where one painting had stood. The journalist photographed it before the curator could explain what he believed it meant.
A convenient account | Staff said Bea disliked criticism. The journalist saw how neatly the explanation turned every reported insult into evidence against her. He had already heard three people repeat the same story about an opening night. When he asked what scene they had witnessed themselves, two remembered hearing about it later in quite different rooms. || She asked each staff member for an example, then noticed they all supplied the same phrase. Nobody could remember where they had first heard it.
What the records show | Bea had requested access to the supply cupboard three times. Her notes said nothing about the portrait everyone wanted to discuss. Dates were printed in the corner and replies were recorded beside other requests. The journalist copied those pages first, because for once the evidence had somewhere to go other than into a guess about a painting. || The cupboard key hung from a register at reception. On two of the days Bea wrote in, the space for the person on duty was blank.
The curator's script | The curator asked to read the story before publication. He wanted his efforts to support Bea to appear near the top. He suggested that a sentence about the residency's generosity would make both sides feel heard. The journalist noticed that generosity was one of the few subjects the missing artist had been allowed to refuse. || He returned her questions with complete sentences she could quote. A casual note about the artists' invoices received two words and the wrong attachment.
The delivery driver | A driver remembered Bea patiently explaining how to wrap large paintings. She had spoken freely when she had a reason and knew who was listening. The driver still had a piece of the stiff wrapping in his van. It bore Bea's diagram of which end to open first, and he had kept it because instructions that good saved him time. || The driver had kept a cardboard corner Bea had made because it worked better than his own. He took it out of the cab to show her.
Another reason | The journalist found a spreadsheet showing the residency's artists were charged for supplies they had been promised for free. The totals were small enough to overlook one by one. Read against the delivery forms, they explained why a painter could follow the rules and still find herself unable to finish a funded piece of work. || One charge appeared every week even though artists could rarely enter the cupboard. The journalist called two former residents and asked whether they still had their bills.
A correction | The first draft interpreted the empty room as a symptom. The evidence supported a less dramatic story about a deliberate departure. He rewrote the first paragraph while the image of the studio remained open on his screen. The same swept floor that once looked like evidence of distress now looked like the work of someone who had packed carefully. || She removed her description of the room and put the recorded requests in order. The passage grew shorter and told the reader something she could prove.
An unanswered letter | Bea declined an interview. She asked the journalist to verify the charges and leave her personal history alone. The reply gave him a number to call at the supply company. He crossed her childhood friend off his contact list and still had enough questions left to fill two pages of his notebook. || She wrote back with the numbers she had checked. For the first time in their exchange, her questions could be answered without Bea describing herself.
The opening | The curator read the published piece in a room filled with Bea's paintings. The wall text no longer explained what she had been thinking. People kept returning to one picture of hands at work. Without the old explanation beside it, the curator could hear three visitors offer three readings, and none needed to be a report on the artist's health. || A visitor stopped reading a label and looked over at the bell on the reception desk. The journalist recognized the change of attention from her own first day.
A private person | The journalist never learned all of Bea's reasons. Publishing a narrower account made room for something the widest speculation had crowded out: her choice. He had thought the ending would be the moment someone finally spoke. At the next exhibition he passed a small correction pinned to the wall and understood why it mattered that she could still decline. || A former resident later offered a theory over coffee. This time the journalist could listen without wondering whether she had found a better ending.
`,
  "none-of-this-is-true": `
A borrowed microphone | Lio started a local radio series where strangers could correct a story people regularly told about them. He placed a piece of tape over the microphone's red light while he tested it. People talked differently once they could no longer tell the exact instant their words had begun to be saved. || At the first test, the microphone caught the sound of a tray sliding across the table. Lio remembered how much could be heard before a word was spoken.
The first recording | Amara said an old friend had sabotaged her shop. She told it fluently, and the account sounded complete. She remembered what coat she had worn to the closing and how the key stuck. Lio could hear the texture of a real memory without knowing whether she had seen the act she had come to describe. || When he checked the street name, Amara spelled it before he finished asking. It made him feel as though she had taken him through every detail.
Two invitations | Lio invited the friend to talk. Amara mentioned the appointment online before the friend had decided whether to attend. The friend's answer took two days, during which listeners debated what her silence meant. By the time she wrote back, she had acquired a reputation on a program she had never heard. || The friend sent a short reply asking where people waited outside the studio. Lio read it beside his open calendar and moved the appointment to a quieter hour.
A different chronology | When the friend agreed, her receipts gave different dates for two crucial events. Both women sounded equally sure of themselves. He asked each of them to put the receipts in order without explaining them first. The arrangement left a gap at the point where the most confident sentence in his introduction was supposed to go. || A receipt had been printed twice because the till jammed. Lio wrote down which date belonged to the visit before he put either recording into the edit.
The missing week | A repair technician remembered the week neither account covered. The shop's sign had been taken down for rewiring, not as a public accusation. The technician showed him a photo of the blank wall with wire trailing from the brick. He remembered Amara wanting the sign back in time for a sale, and nothing about the quarrel. || The technician took out a phone photo of the old fitting. Behind his shoulder the shop window displayed a notice neither woman had mentioned.
The winning edit | A producer demonstrated how removing one question made the friend sound evasive. The edited clip would travel farther than the full exchange. The room sounded identical on both sides of the cut. Lio knew he could take advantage of that and also knew how difficult it would be for the woman to prove which sentence he had removed. || Lio put the two cuts on neighboring tracks. Playing them back one after another, he could scarcely believe they used exactly the same reply.
An anxious listener | Lio tried the draft on someone who knew neither woman. The listener invented a motive for each before the first advertisement. He played the beginning again and noticed the quiet suspense music the producer had put beneath one name. With the music down, the listener was less sure who had come to the microphone to lie. || He asked what had given the listener that idea. She remembered a deep breath near the end, when someone in the next room had shut a door.
Putting back the question | Lio restored the pauses and read out what the surviving evidence could establish. The episode became harder to summarize. He kept his introduction short enough to leave the timestamps intact. For the first time the station had an episode about a closed shop in which the close of the story remained open. || The longest pause came after a question about the repairs. Lio left enough of it for the listener to hear that someone was thinking.
Their separate replies | One woman thanked Lio for the result. The other said he had hidden the truth by making everything sound uncertain. When he wrote back, he listed exactly which new information might change the account. One woman sent him a photograph; the other said the right listener would not need any more proof. || Lio sent each woman the other's written response before posting it. Both found a factual detail they were willing to correct once they could see the wording.
Next week's form | The next guest could approve quotations, and the audience could see corrections. Lio kept asking how much power that left with the person holding the microphone. He set a second headphone jack into the recording desk so guests could hear the edit with him. Their presence changed the decisions even when they pressed no buttons. || When a guest spotted an error in her street name, Lio logged it with the date. It was a small trial of what the form would have to do.
`,
  "the-god-of-the-woods": `
An empty place | A volunteer named Ellis vanished during a mountain cleanup. The organizer blamed a visitor who had argued with Ellis the night before. At first there were wet gloves and birds in the brush, and nothing to establish an emergency. The alarm grew louder after the organizer named a suspect; the ground still gave the searchers no direction. || By dusk a spare pair of gloves was the only thing left on the registration table. Ellis had written a name inside each cuff.
The official route | A map showed two paths, though the owner of a nearby lodge used a third to reach his private spring. The map's fold ran through the spring. One local recognized an extra bridge symbol beneath a smudge and told a searcher that guests were usually steered away from the sound of water there. || The paper map showed the spring at the wrong elevation. A hiker who had filled her bottle there twice offered to lead them to the tap.
Old instructions | The maintenance staff had been warned against mentioning the private path to guests. A cleaner drew its entrance in pencil. She drew only the first turn before checking whether the door was closed. Having spent years hearing directions given out loud, she remembered the bush they cut back before every visit by an inspector. || One worker carried the instruction folded behind his name badge. He had kept it because the lodge changed its story whenever a visitor asked about the fence.
What counts as missing | Ellis had been checking drainage below the spring. The organizer had removed that assignment from the record after the alarm. The clean copy on the noticeboard assigned him a path the others had already checked. A volunteer found the muddy first draft folded in an apron, where the original note had stuck to a sweet wrapper. || A volunteer remembered Ellis asking why one inspection box was empty. The revised checklist made it look as though there had never been a box there.
An older incident | Years earlier a worker had slipped in the same place. The lodge paid for his care after requiring him to leave the job. Through the winter the injured man had told his family he fell while walking his dog. His daughter still recognized the lodge's boot marks in an old photograph the insurer had asked her to keep. || The injured worker had saved a receipt from the ride downhill. When he showed the search team where the driver stopped, they found a gate they could open.
The quieter witness | A teenager remembered Ellis borrowing a measuring tape. He had kept quiet because the lodge paid his father's wages. The boy described how Ellis tested the tape against the rail in case it had stretched. That small detail placed him uphill after the official schedule said everyone had returned to the camp. || He took his own tape from a pocket to show them its length. Ellis had asked for something longer than that, long enough to measure the culvert.
Beyond the fence | The searchers found Ellis hurt beside a fallen culvert. The supposedly private path was where much of the town's water entered the valley. They heard a loose branch tapping the pipe before they heard Ellis answer. One searcher walked downstream to warn the houses about the culvert, while another stayed close enough to keep him talking. || Ellis could hear the radio call but had barely enough breath to answer. A rescuer knelt by the bank until she heard a boot scrape against the pipe.
After rescue | The organizer expected relief to end the questions. The cleaners and maintenance staff arrived at the debrief together. The staff carried marked copies instead of waiting to be asked for their memories one at a time. Their edition of the story began years before anyone had reported Ellis missing. || One cleaner brought a roster to the meeting and pointed out how often she had worked there alone. Others asked for copies before the discussion ended.
One map for everyone | The next edition showed the third path and its risks. Workers received authority to close it after storms. They hung the map at the shop as well as the lodge. That first week a resident called about a troublesome drain and a maintenance worker had the authority to put a notice on both sides of it. || A returning volunteer circled one bend she thought needed a handrail. This time her mark stayed on the map until the work was scheduled.
The part left hidden | Ellis recovered. The town still had to decide how many apparently private arrangements affected everyone downstream. At the next council meeting he found his borrowed tape on the table beside the revised map. The town had corrected the picture of the spring; it still had other lines to follow. || Ellis unfolded the new map outside the lodge. Two visitors had already chosen their walk from it, and neither needed to ask whose permission to seek.
`,
  "project-hail-mary": `
The cloud chamber | A storm knocked out the power between two remote seed vaults. The northern vault had warmth, and the southern vault had an intact cooling circuit. The insulated vaults had been designed to manage trouble independently. On the panel in front of Sol, all that careful redundancy was reduced to two lamps, each showing the failure the other building could have endured. || There was a grease mark where someone had taped an emergency number years before. Sol pressed the detached scrap back down even though the line was dead.
A first signal | Each engineer could only see the other's pressure readings through an aging telemetry link. Sol changed her pressure in a pattern she hoped looked intentional. She listened for the familiar double click from the receiver. When the reading held and fell three times, the pattern made her willing to entertain an idea that would have sounded foolish an hour earlier. || Sol waited through a full cycle before answering. The next change came at precisely the same interval, and she began writing down the times.
One shared number | The other engineer copied the rhythm and then added a pulse. They devised a way to count time without agreeing whose clock was correct. Her counterpart insisted on repeating their simplest sequence until each could predict it. Sol stopped trying to send a long explanation and began testing one fact at a time against the movement of the gauge. || She drew ten boxes and crossed them out as the pulses came in. The count told her for the first time that someone else was checking her arithmetic.
A false translation | Sol mistook a low reading for a request to open a valve. The sudden temperature drop taught them both to confirm commands in pairs. Frost appeared on a joint she usually touched with bare fingers. She wrapped it loosely and sent the agreed signal for uncertainty, a signal they had not expected to use so soon after inventing it. || The falling gauge was the only answer she needed. She marked the mistaken signal on the table so she could recognize it at a glance later.
A workable model | They drew the connecting pipe from its measured response. What looked useless on one side could feed the other under a different pressure. She traced the route with a pencil, pressing harder at every point where the readings disagreed with the drawing. The real pipe ran under the building and did not care which side was thought to own it. || Sol tested the sketch against three earlier readings. It explained one tiny movement she had originally dismissed as a fault in the display.
A difficult exchange | Combining the systems meant risking the backup each side had been saving for itself. The lowest readings gave them little time to decide. Sol made a quick list of the trays they were choosing between. A name on a drawer was enough to remind her that the cultures above and below the line came from different communities growing food in the same climate. || She walked the length of her backup room before making a decision. Every tray had a person's initials on it, and none had arrived by accident.
Signal confirmed | The southern engineer repeated the instruction twice before Sol opened her valve. A low hiss traveled through the joining pipe. The gauge hesitated at the center mark. Half a room away she could hear her colleague beating time against an equipment housing, and she waited for the last count before putting both hands on the wheel. || She kept one hand on the wheel until the agreed number appeared. On the other display she watched her counterpart hold steady for the same length of time.
Life on both sides | Temperatures steadied. Both vaults had lost a few trays and recovered most of what they were established to protect. The team left the spoiled trays in place until they had written down their losses. People planning the next reserve needed to know which seeds were saved and which had depended on luck. || Sol wrote down the tray numbers that had gone above their limit. The south vault sent its own count, and they left both lists on the screen.
The engineers meet | Weeks later Sol met her counterpart at the thawing service gate. They recognized each other first by the habit of counting before answering. Sol held up two fingers when a question escaped her in the noise. Her counterpart began counting without prompting, and they laughed at how easily they had fallen into the rules of an empty pipe. || Her counterpart took a stained scrap of paper from a coat pocket. It held a drawing of the same pipe, tilted in the opposite direction.
A shared reserve | The rebuilt vaults kept a line between them and added a common set of controls. The connection became part of their safety plan. A third building later asked to join their practice drills. The first question they agreed to ask was how much they could afford to share before there was anyone on the other end in need. || They added a drill for staff who had never seen the other vault. The first lesson was to check both readings before either person reached for a valve.
`,
  "dark-matter": `
The response window | Val received a copy of a recording she had erased years ago. In it she had accepted an orchestra job that would have taken her abroad. She had left the tape running long enough to catch the scrape of her own chair. That small noise was what made her reach for another listen, when nothing in the recorded answer sounded like anything she remembered saying. || She played the first few seconds again to hear the room around her answer. Someone had been closing a case, and she remembered its squeaking latch.
A second tape | Another recording showed her declining the same job. Both began with her real voice and diverged halfway through a breath. Val measured the silence before that breath with the mixing software. The timecodes matched, although afterward the voice on each tape adopted a different speed as if it were learning to live in another body. || In the second recording she laughed a little sooner. Val pressed pause and tried to recall what she had been most afraid to say that day.
A better room | She arranged to meet a musician from the imagined future. He described beautiful tours and the long evenings when touring had become work. He showed her a photo of the first apartment they had stayed in on tour. She remembered wanting its view without having imagined how often a person in that room would long to come home. || He knew exactly which chair she would have occupied. When she asked about the woman who had actually sat there, he could remember only her last name.
In the kitchen | Val's partner asked what she was looking for in these recordings. Val said she wanted to know which choice had been the real one. A pot began to boil while she was explaining it. Her partner waited until she turned the stove down, then asked what an answer could give her that she was afraid to ask for in this life. || The kettle switched off while she was trying to answer. Her partner poured their tea and waited long enough for her to tell him about the music.
An awkward answer | Their daughter overheard and asked whether wanting another life meant Val wanted her gone. Val sat down rather than answering from the doorway. She tried to remember the first time she had put her daughter's name into a song. The recollection let her answer a different question from the one she had rehearsed in the kitchen. || Val asked her daughter which of their own recordings she'd want to keep. She chose a birthday tape with three false starts and both of them laughing.
What an identity costs | Val tried rehearsing with the traveling orchestra for a week. None of their shared history helped them understand how she played. One musician listened patiently when Val asked how they usually began a difficult movement. She waited to recognize a gesture from the other recording and missed the quiet signal the woman in the room had actually given her. || At the end of a long rehearsal somebody asked where Val had trained. She named the teachers she usually talked about with people who already knew them.
The third idea | A friend suggested she teach and perform locally. The possibility had seemed too small while she was weighing two grand versions of her life. She borrowed a rehearsal slot at a school that needed its piano tuned. After three afternoons of work, her hands ached in a way she could explain without comparing the room with any other. || Her friend showed her a hall with a quiet piano and a committee that needed help. Val could walk there from home with one case.
The empty cases | Val boxed the recordings. She kept a recent rehearsal where the whole group could be heard finding its tempo. She kept the false starts at the beginning of the rehearsal. On the recording someone laughed when they all came in a bar early, and nobody sounded like they wanted to start their lives over. || The sound of someone taking a breath before their entrance made her leave it on. She knew which player it was without looking at the file.
Three truthful answers | She had wanted the job, loved the life she built, and still wanted more time for music. Each statement stood. She explained them to her partner without trying to make the last one soften the first. When he asked which evening she wanted to keep free, at last there was a question they could settle. || At dinner she asked for Wednesday evenings to practice. Her daughter checked the calendar and asked whether Val could help her with something on Thursdays.
A live recording | At her next concert, Val asked her family to sit close to the stage. She was making something she could remember without needing to compare it. The recording kept the sound of a chair scraping backward just before she began. This time Val knew exactly whose chair it was and why the person in it had come. || Later she listened just far enough to hear the hall settle. From her family's row somebody had muffled a cough at exactly the right moment.
`,
  "this-is-how-you-lose-the-time-war": `
Fifteen seconds | Two orchard cooperatives competed for a limited water release. One irrigation engineer secretly left an extra fifteen seconds in the other side's schedule. She entered the change during a slow rotation of the dial, when she could hear the water through the pump housing. The display hardly changed; in the channel the first splash reached the other side. || By the end of the first shift someone had marked the gain on a paper calendar. In neighboring rows, the two figures looked like a single entry.
Small returns | A spreadsheet came back with a better formula. Neither engineer signed the note, but both recognized its careful attention to waste. A note beside the altered cell explained why its author had taken a different rounding method. She read the explanation twice and imagined a person who had spent as many evenings staring at a dry ditch as she had. || The corrected sum was smaller by the amount lost in one bend. The engineer who'd missed it left that cell highlighted until the next review.
A shared language | They began leaving explanations beside each altered line. The comments started with numbers and gradually made room for what they each stood to lose. A comment about the pump's health led to one about the neighbor who fixed it. Soon both were writing for a single anticipated reader while keeping their signatures away from the record. || One explained why she measured in the morning, when the banks were cool. The other checked her numbers at dawn and finally found their agreement.
The order | Their managers demanded more water for their own orchards. Each engineer was asked to treat the old calibration notes as evidence of theft. The manager printed the relevant rows without the explanations. On paper the edit looked like a subtraction from one place, because nobody could read what the other person had put back. || A manager tapped the number he expected at the weekly meeting. An engineer folded up the chart on which she'd already sketched the consequence.
What was learned | They used the notes to estimate how long roots could survive without water. The trees did not recognize the political boundary. One table showed root depth and the time it took for water to reach it. A gray border marked the division between the cooperatives, though the measurements passed through it without a change. || The leaf counts closest to the channel had survived shorter intervals. The engineers asked both crews to measure the trees at the far fences too.
A public choice | One engineer published the whole record. The other added her name before either side could blame a single member of staff. The second name appeared in the file before the first engineer left work. She waited by the dashboard and watched the shared record become impossible to read as a rumor belonging to one orchard. || They posted the timings alongside the notes so anyone could check the sequence. An orchard worker found a missed correction before either manager commented.
A hard reckoning | Growers were furious about the unauthorized changes. Some understood the arithmetic only after the engineers walked them through the dead rows. At the end of the row a grower pulled up a dead sapling. Nobody argued after seeing the roots, which made it possible to begin arguing about a better rule instead of a convenient culprit. || A grower brought a handful of pale leaves from a row she had nearly lost. It was the first evidence in the room everyone could inspect.
A dry month | The cooperatives agreed to try shared scheduling. The engineers lost their authority to change the release times without approval. They attended the release meeting together without being the people with passwords. A grower who had lost part of his crop asked both to check the new arithmetic before everyone voted. || Crew members took turns standing at the shared gauge. The first shift brought a folding stool and left it for the next orchard.
The longer answer | The north orchard sent fruit to the south at the end of the season. Its owners attached a copy of the new reservoir agreement. Some of the fruit was bruised from the drive. The recipients put it on the kitchen counter anyway and offered to bring a crate of their own when the late harvest came in. || A note tucked into the crate listed where the apples had grown. The recipients recognized a row they'd first read about in an argument over measurements.
A line that stays | The engineers kept annotating it together. Their colleagues found the comments oddly tender for an agreement denominated in liters. One comment beside a water reading asked whether anyone had checked on the old pump after the frost. The reply came from three growers; both engineers recognized the habit they had begun teaching each other. || The next engineer asked why a particular calculation began in August. Both women referred him to the same comment, which included the weather and the name of a tree.
`,
  "normal-people": `
After class | Isa and Leon conversed easily while waiting for the evening bus. In daylight they rarely greeted one another outside the classroom. Leon knew which seat let her see the river after the turn. She kept that small thing separate from the hall at college, where she felt she needed companions who were easier to explain to everyone. || When the bus came they nearly always sat apart. Isa sometimes put her hand on the window to see whether Leon's reflection would look back.
A crowded room | At a party Leon failed to save Isa a seat. He assumed she had chosen to stand with people from the debating club. They both saw the sweater he'd laid on the chair. Isa wondered who he was saving it for, and Leon kept it there until the room was nearly empty, unwilling to admit that it mattered. || A friend squeezed past holding two glasses. Leon moved his coat from the empty chair just as Isa turned toward the door.
Easy stories | Isa decided he was ashamed of her; Leon decided he was in her way. Both found it easier to tell friends than talk on the bus. By Monday each had heard an account of the party that sounded like proof. Their friends had done the generous thing of taking their sides and the damaging thing of leaving no room for other versions. || Monday brought each of them evidence that could have weakened the story. They spent the afternoon telling their friends what had happened at the party instead.
Different maps | At the city college Isa had introductions in nearly every department. Leon could explain any assignment and did not know whom to ask about a rent deposit. He kept reading the line that said references were required. Isa could have named three people he could ask by the time she reached that line, which was why she had never noticed it before. || Isa showed Leon a door she used when the main building was locked. He took a different route because the guard there had always asked him for a pass.
The borrowed money | Isa offered a loan without asking how much he needed. Leon heard reassurance and judgment in the same suggestion. She had done her arithmetic before asking and assumed he would hear the care in it. He began applying for extra shifts rather than explain why her generosity had made him ashamed. || She named a sum large enough to cover what she imagined. He had planned to ask for considerably less and now had to explain why.
Broken contact | They stopped messaging after a reply arrived too late. Each had spent the delay designing a reason the other person must have intended it. Isa started writing messages she never sent on the trip home. Leon saved the sound of a familiar voice in a noisy room and did not know how to tell her it could still catch him off guard. || Isa kept one draft open until her battery died. Two streets away, Leon watched a bus leave and decided to wait for the next one.
A smaller truth | Returning home for a wedding, Leon said he had been frightened to ask for help. Isa said how much she had wanted him to ask. They spoke in a corridor lined with coats, so quietly nobody on the dance floor could have heard. It helped to look at the things people had left on hooks instead of immediately facing each other. || They carried a stack of empty plates back into the hall. The ordinary errand gave Isa somewhere to look while she told him what she'd assumed.
The new habit | They began repeating back what they thought a difficult remark meant. Sometimes the repetition showed them what had never been said. They had to practice it during a dull argument about a train. By the time they reached the platform, they could recognize the tiny pause in which an old suspicion usually became a certain fact. || One night they discovered they'd been arguing about two different weeks. Leon took out his calendar and made enough room on the table for hers.
An attractive offer | Isa was offered work far away. Leon asked what she wanted before telling her what he wanted. She described the new city with enough detail that he could picture her waking up there. When he finally answered, he included how proud he was alongside what he was afraid he might lose. || She started by describing the students she'd be working with. He asked how long she'd known she wanted that kind of work and listened to the whole answer.
The time between | They let the next bus go while they talked. Neither could promise a painless decision, but both could hear the real one taking shape. A second set of headlights appeared uphill after a while. They decided to finish the conversation before they boarded, even if it meant asking questions neither had learned to say neatly. || Another route was coming past in half an hour. They bought something warm and stayed where they were, both willing at last to let the timetable change.
`,
  "the-loneliness-of-sonia-and-sunny": `
A remembered address | Dev and Lina met while searching a municipal archive for houses their families had left before either of them was born. The archive ran cold in summer, and staff loaned them a blanket to share over their knees. Everything in the room was catalogued except the personal reasons that brought two strangers to the same table. || An archivist brought the street index on a cart with one bad wheel. They steadied opposite corners while she pointed out where the numbering had changed.
Two departures | Her grandmother had described a hurried walk to the station. His grandfather always called the move an opportunity. They compared the words for opportunity in the languages they both knew. Neither could find one that explained why the photographs stopped so suddenly after each family took its last walk down the street. || Lina knew her grandmother's version down to the number of steps. Dev fetched another chair when she began to tell the part she usually skipped.
A disputed photograph | They disagreed over whether an unfamiliar face in a photograph belonged to either family. For a week, the argument substituted for talking about why they cared. The unknown person had one hand on a doorway and appeared to be laughing at the photographer. Lina said that was the detail she would hate to give up if the name turned out to belong to nobody they knew. || Dev recognized the roofline but could give no reason the man should be there. Lina asked him to identify what else was visible behind the face.
The translation | A note underneath named a neighbor who had lent the family a cart. Neither family's official account mentioned her. The cart had been returned with a broken wheel, and the writer meant to make good on it. Dev thought about the person who had lost a useful thing while all the stories later followed the people who left. || Lina copied the neighbor's name exactly before attempting a translation. One letter remained uncertain, and she left a little space for it.
Two kitchens | Dev visited Lina's relatives and learned to stop answering every question as if it were an accusation. Lina helped his uncle sort the letters he had kept. They ate at very different hours and learned when questions counted as concern. In the letter box Lina found more scripts than she could read and asked Dev to show her which ones had come from a school friend. || A relative interrupted his account to ask whether he wanted pickle. Dev passed his plate and asked what the house had smelled like from the street.
A complicated return | The old houses were occupied. Their present residents welcomed the visitors and asked them to stop people treating the street like an exhibition. A resident pointed out a small shop that had only just opened after years of neglect. Repeating the name of the shop helped Lina ask something about the street as it was instead of describing the losses she carried there. || A woman showed Lina where she'd planted mint in the yard. Lina recognized the chipped stone beside the bed from a photograph in the archive.
A place of their own | In a cafe nearby, Dev admitted he had hoped the trip would tell him where to settle. Lina wanted to visit again without making the city answer that. They ordered a second tea so Dev would not have to answer immediately. He had treated the trip like a decision he was being sent away to make, and Lina had been listening for it to make room. || Lina asked which neighborhood he had enjoyed walking through that morning. Dev was surprised to name one neither family had ever lived in.
The photographs go back | They made the archive a copy of the neighbor's note. Dev brought his grandfather a picture of the busy street as it looked today. He started telling his grandfather where the baker now stood and stopped when the older man put on his glasses. The picture let him ask a question he had never tried to answer about that street before. || His grandfather held the copy by its edges. After a long silence he asked Dev to read the neighbor's name aloud once more.
An uneven friendship | They kept calling from different cities. Some days one of them just needed to hear another person making dinner. Over the phone Lina heard a pan slide off the burner and an ordinary curse. She recognized the feeling of being allowed into a room where a person did not have to tell a polished story about being alone. || Dev once called while Lina was cutting fruit. She set the phone by the board and let him hear the knife between the words he needed.
What is carried | Lina added a new address to the household book. She left the old ones legible. She left a line after the new address for whoever might come to live there later. By then the book looked less like a set of instructions to return and more like directions for keeping in touch. || Her pencil left a trace in the paper beneath the new entry. She liked that another hand looking for today's address would have a place to begin.
`,
  "dating-dr-dil": `
Five introductions | Nila's relatives arranged a series of introductions at the community kitchen. She accepted because she wanted the kitchen's lease renewed. The relatives introduced Nila as if she had already agreed what she wanted. She watched the steam rise from a pot the committee would sell if the lease failed, and answered with a question about the rent instead. || Someone had written the introductions between orders for rice and oil. Nila took the sheet down before the delivery driver could mistake all of it for errands.
The rival plan | Amar wanted a cooking school in the same building. He regarded promises as useful only when somebody wrote down what they would cost. He took a tape measure to the kitchen and discovered that two people could barely pass between the tables. Nila watched him draw a more expensive plan after the volunteers showed him how the room actually worked. || Amar pointed out the window that would work for a ventilation fan. Nila asked who could afford the classes he intended to hold in the room.
An assigned partnership | The committee paired Nila and Amar to design a fundraiser. Their meeting notes read as if they were planning two different evenings. Her plan began with visitors and his with ovens. The volunteer taking minutes put both on one page before asking who would be cleaning the ovens when the visitors had gone home. || He turned up with a neat diagram and she brought three questions from the kitchen. Both sets of papers ended up under the same greasy saucer.
A useful rule | Nila asked him to check every decision with the volunteers who would carry it out. Amar asked her to budget for the hours they were donating. They asked two cooks across the serving counter what they would give up to stay late. The cooks had different answers, and their decision on the menu now had to make room for a bus schedule. || At the next meeting Amar brought the person who washed the pots. Her first suggestion saved enough time for two volunteers to take the early bus.
The first rehearsal | Their carefully priced menu fell flat. An elder showed them a simpler dish everybody knew how to make in a crowd. The elder asked the organizers to stop naming portions and taste what they had made. Amar had to admit just how much the cheaper dish improved when someone understood when to stop stirring it. || They spent the next hour learning how to make it in batches. Nila laughed when Amar tried to write exact measures for the elder's handful.
An affectionate quarrel | Amar told Nila he liked how she expected things to fit together. She suggested he could show affection more directly than by adjusting her spreadsheet. He began to show her a set of numbers where he'd blocked out tea for two. She kept her hand on the folder until he was willing to say out loud what he had taken the time to plan. || They checked the oven and found that both timers had been running. Amar volunteered to wash up while Nila worked out which tray needed more time.
A public misunderstanding | A relative announced that the two had settled their future. Nila and Amar agreed to correct the announcement together. During the correction Nila held the microphone near enough for Amar to interrupt. Instead he added one careful sentence about what they had agreed to and thanked the relatives for listening this time. || Amar called his own aunt and handed Nila the phone only after the announcement had been corrected. Nila followed up with a time they could visit together.
After closing | The fundraiser covered six months of rent. They spent the following evening doing dishes with everyone who had made it work. The cooks handed the pair their aprons without comment. As the hot water emptied, everyone compared which prices they had got wrong, and the two people who had proposed the event got to listen. || One of the largest donations came in small notes bundled with kitchen string. They opened it over a cleared counter so none would slide behind the stove.
A first date | Instead of converting the evening into another committee meeting, they booked a table and paid someone else to cook. Nila joked about counting tables for a better layout. Amar set his phone down before he could do the math, and they managed to find out which dish each would order twice. || When the food came Amar asked if she wanted to share an extra plate. She thought about it, said yes, and cleared a little room between them.
Room for disagreement | Their plans still differed. Both now understood there was a difference between supporting a household and designing it on someone else's behalf. She still hoped he might come to love the noisy kitchen, and he still hoped she might come to like keeping accounts. Neither put those hopes into the plan as a condition of being there. || They returned to the committee with separate proposals and brought each other tea. The volunteers were relieved to discover they were still free to argue.
`,
  yellowface: `
The missing byline | Ben was invited to turn a neighborhood theater's workshop recordings into an article. The editor asked how much of the project he could claim as his own. There were long stretches of people laughing and shifting chairs on the recordings. Ben initially cut them from his notes, leaving an account that sounded as if nobody had reacted to anyone else until he arrived. || The first tape opened with someone explaining who was free to record that day. Ben skipped ahead and began taking notes when the story became interesting.
A marketable speaker | The editor suggested using a pen name that implied Ben grew up in the neighborhood. Ben heard an offer of access and decided to call it marketing. He tried the name at the bottom of a draft twice. The second time he worried less about whether it was true and more about whether the editor would find it convincing. || Ben said the name aloud twice before agreeing. By the time he filed his copy, he had left room for the editor to invent a short biography.
Borrowed detail | At the workshop a performer had described a family's eviction. Ben used the detail to give his article a clearer ending. He had admired how the performer paused before naming the street. In his own draft the pause became a crisp revelation, although it had been the moment when she decided if she could trust the people in the room. || He remembered the performer's hands flattening an old envelope as she spoke. When he placed the envelope in his article, he cut the moment she'd put it away.
Quick recognition | Readers praised the specificity. One asked how Ben had obtained the family's permission, and he offered an explanation about interviews in general. In private he opened the agreement and scrolled past the line for publication rights. He told himself he would return to it after the attention had passed, when asking a question would be less expensive. || He started a reply praising the workshop's generosity. Then he looked at the question again and realized the reader had asked about one particular family.
A visible gap | At a public reading, the performer recognized her story. Ben recognized how much of his confident authority depended on her sitting quietly. She spoke the true street name before anyone else could ask. Several listeners looked from Ben to the program, and for the first time he could hear how little his answer said about her authority to speak. || She waited until the audience finished applauding to tell him the envelope had been her mother's. By then he had signed three copies for strangers.
The clearest account | She asked to see the original workshop agreement. It allowed internal recordings, not publication. The paperwork was only two pages and nobody needed to interpret the last clause. When the editor called it conventional language, the performer asked which of them had ever been allowed to break its convention. || The permission form also had a space for additional uses, and hers was blank. Ben turned over the sheet to make sure there was nothing on the back.
A share of the work | The theater proposed a revised article with shared authorship and a payment. The editor said the piece would lose the clean account of how it came to be. The new agreement itemized research and writing separately. Ben began to see how he had profited from blurring those jobs, particularly by leaving others with the costlier one to perform for free. || They listed the hours she'd spent making the performance and checking the facts. The sum treated work she'd already done as work someone owed her for.
An unromantic agreement | Ben withdrew the published version. The performer kept the right to decide which parts of the material could appear again. They made a little list of where the old draft might still turn up. For each copy they discussed what kind of correction belonged with it before trying to write a single graceful statement about what had happened. || A correction ran with her approval and carried no fresh details from the recording. Ben waited for the editor to send her the proof first.
New work | Their eventual collaboration was narrower and more accurate. Its masthead was crowded, and everybody on it could explain what they had contributed. A reader asked who had proposed the ending. Two contributors disagreed about the answer, in public and without embarrassment, because both now had a place to explain how the piece had changed. || A reader thanked them for explaining where one detail came from. The performer recognized parts of her work she could still use in a different room.
Who was invited | When the publisher offered another commission, Ben asked which storytellers were being paid to pitch and which had merely been asked to provide material. The editor sent a list of names and fees instead of another bright explanation of their approach. Ben could see which invitations still needed to be made before anybody wrote the opening paragraph. || He sent the editor the theater's contact information before suggesting an angle. The first answer came back from someone who had attended the original workshop.
`,
  "midnight-at-malabar-house": `
The canceled ledger | During a city archive move, clerk Meera discovered a packet of compensation claims missing from its box. A supervisor warned her against disturbing a completed audit. The packet had been sewn with red thread and its weight had bent the shelf lining. Meera kept touching the shallow dip in the paper while the supervisor explained how many things an old building could mislay. || One page still had a strip of carbon paper beneath it. Meera could read a claim number in reverse that somebody had crossed out on the cover.
An easy explanation | The transfer team blamed a clerk recently hired from outside the city. Meera's receipt book showed the packet had been checked out earlier. She traced the indentations under the signature as far as the duplicate slip. The new clerk had been assigned the evening shift, and his first written instruction told him exactly where to look when folders were absent. || The new clerk had stamped delivery slips in a different office on both days. Meera brought him the carbon copy so he could check the dates himself.
The unlabeled door | One signature led to a storage room used for official visits. It held portraits, refreshments, and a cabinet nobody had inventoried. The door opened without a sign and its hinge gave a single long creak. Meera waited until the echo passed, then counted the shelves that had never been numbered in the transfer plan. || A storage tag on an empty nail belonged to the compensation cabinet. Meera copied its number before asking who normally signed out the visit-room key.
A reluctant witness | An attendant remembered hearing officials discuss the claims. He had not written it down because nobody had asked him to speak. He described the linen being changed while the visitors spoke. The porter remembered the hour as well, but only if he was allowed to begin with the preparation for lunch that everyone else had treated as irrelevant. || He remembered bringing fresh water while the officials asked for an envelope. Meera noted the time he refilled the jug on each shift.
The ordinary clue | All the missing forms mentioned one contractor. A stamped envelope showed the contractor had appealed its fines without telling the applicants. A date on the envelope answered a question Meera had not asked the audit for. It showed that the people affected by the delay could not possibly have known which office had stopped the money. || The envelope had been franked by a clerk who wrote down every charge. She checked the ledger and found a second envelope mailed to the same desk.
A narrow mandate | Meera was permitted to recover the packet. The deputy told her explicitly that assigning blame belonged to a different office. He held the permission slip down with a paperweight until she agreed to bring an accurate inventory. Meera said precisely what she intended to write, which made it harder for either of them to pretend afterward. || Meera asked the deputy to initial the order. Beneath his mark she left a space for the day the packet was to be returned.
Two records | She returned the forms to their box and entered the actual checkout sequence in the public register. The deputy could no longer treat the sequence as an internal rumor. When a visitor requested the authority to see the register, the attendant pointed to the rule on the front. He had been waiting all year for someone to ask for a record of what he did. || She used the same dark ink for the recovered forms and the transfer sequence. Whoever opened the box next would have both before turning a page.
The difficult interview | Each official described a minor exception to standard procedure. In order, the exceptions added up to a system that stranded the claims. She read each official's own account back to the next. The answers stopped sounding like misunderstandings when she could put their names beside the turns in which a family had been asked to come back. || One officer said he'd only lent a key. Meera read the dates in order until he remembered that the person he'd lent it to had asked twice.
A modest result | The city reopened the claims and took the attendant's statement. Most newspapers treated it as an administrative repair. One applicant recognized her own neat signature after years of being told the form could not be found. She sat in a corridor chair until a clerk stamped her receipt and said who would handle it next. || The first claimant to return carried a duplicate form with a careful fold worn through the corner. Meera showed her the receipt number on the copy she had kept.
The city remembers | Meera taught the new clerk how to check the register. Together they wrote down exactly who could borrow a file. The clerk chose not to erase the old pencil marks. In daylight they showed precisely what a reader who knew the register was looking for, and that knowledge now belonged to two people. || The new clerk noticed a blank entry Meera had grown accustomed to seeing. She moved her chair over so they could trace it together.
`,
  "club-you-to-death": `
The trophy case | A private tennis club discovered its founder's trophy missing. The committee demanded an answer before the weekend open house. Niki learned the dimensions of the missing object from a pale rectangle on the shelf. The photograph in the program hid the inscription behind the founder's hand, making it impossible to tell what the club had lost. || One rectangle in the dust was the only sign the trophy had been standing there that week. Niki measured it before the cleaner began her rounds.
Members only | Niki, the club's new administrator, learned that six members held cabinet keys. The committee asked her to start with the cleaning staff anyway. The cleaner set down her keys on an empty court where the committee could see every tag. She could open the outside gates and the washrooms, but had never been allowed into the cabinet in question. || The key ring a longtime member produced had no label for the cabinet. He could still choose the right key with his eyes closed.
A list of favors | The club lent equipment and rooms through unwritten favors. On paper, nobody had borrowed the trophy. A steward recited the list of usual exceptions from memory. Niki counted the people authorized by custom and compared it with the number the committee had called unlimited when someone poorer appeared to be involved. || A string reel lent to a regular had been entered in a coach's name. Niki put the two dates next to each other and checked who signed the return.
The rehearsal | A junior coach remembered a photo session involving the founder's grandson. The coach had been told to forget about the booking. The coach had spent an hour moving folding chairs so the trophy would appear in the shot. He remembered the grandson carrying a padded box while everyone else waited for him to leave. || The camera clock had been wrong for months. The coach dated the picture by the torn net behind the grandson, repaired the following Tuesday.
What an object proves | Niki found the trophy in a furniture repair shop. A private customer had requested that a name be removed before the anniversary. The repairer wrapped the trophy before turning it over. The work order still sat in a plain folder next to a broken clock, without a single indication that someone called the object the history of a club. || The repairer showed Niki the order pinned above the polishing cloth. It contained instructions about the old lettering and an address for returning the trophy.
An awkward inscription | The name belonged to a woman whose years running the club had been reduced to a single mention in the official history. She had settled disputes, set the first coaching fees, and left after being asked to volunteer another year. The official plaque used the more delicate description of a temporary vacancy. || From the yearbooks Niki learned the woman had started the junior league. Two current members found their childhood names on the first team list.
An official story | The grandson defended the alteration as making the display simpler. Niki asked whose memory had made the old label complicated. Niki asked the grandson to read the full inscription at the meeting. The moment he hesitated over a name was the first time several members realized they had been relying on him to read it for them. || Niki asked him to read both versions aloud beside an old photograph. The name he skipped was the one the founder had been standing beside.
A packed meeting | The staff presented their own annotated history. Members found out how much of their cherished club had run on people excluded from the annual photograph. A woman from the kitchen brought the seating list from the first meeting. It became possible to point to everyone who had helped organize the place, even when the camera had been pointed in another direction. || One member finally recognized the handwriting on every tournament card he had saved. The staff member who'd written them sat three rows behind him.
The repaired trophy | The inscription stayed. The new display listed the staff who had kept records and invited them to explain it themselves. One groundskeeper showed the younger players the handwritten page where the anniversary date had first been agreed. Having someone read it aloud brought more people to the case than the old speech usually did. || They set an old team photograph beside the polished cup. One of the people in it came to check that the caption spelled her name correctly.
Opening day | Visitors came for the courts and lingered by the case. Niki posted a new register where every borrower signed under the same rule. The grandson was among the first to borrow a set of practice cones. Niki handed him the same short pencil she left for everyone and waited until he had found the line reserved for his own name. || A young visitor turned from the register and asked who gave the first lessons. Niki called over the coach instead of answering from the brochure.
`,
};

// Locus-anchored study guides for sacred texts (public-domain / Viśvarūpa references).
const sacredStudyGuides: Record<string, Omit<StoryPage, "sourceKind">[]> = {
  mahabharata: [
    {
      title: "Ādiparvan: The Nested Frame",
      citation: "BORI Critical Edition · Ādiparvan 1.1.209 (mbh:1.1.209)",
      visvarupaUrl: "https://visvarupa.pages.dev/explore/mahabharata/read/1.1?v=mbh:1.1.209",
      paragraphs: [
        "Ugraśravas opens the Mahābhārata at Naimiṣa Forest not as a simple tale of heroes versus villains, but as an encompassing inquiry into dharma, lineage, desire, and ruin across eighteen parvans.",
        "Key concept: itihāsa (“thus indeed it happened”) — narrative history treated as a living laboratory for ethical judgment when competing duties refuse clean separation.",
      ],
    },
    {
      title: "Sabhāparvan: The Dice Match & Silence",
      citation: "BORI Critical Edition · Sabhāparvan (the court assembly)",
      visvarupaUrl: "https://visvarupa.pages.dev/explore/mahabharata/read/1.1?v=mbh:1.1.209",
      paragraphs: [
        "In the assembly hall at Hastināpura, Yudhiṣṭhira gambles away kingdom, brothers, and Draupadī under the weight of royal protocol. Draupadī’s piercing question—whether a man who has already lost himself can stake another—exposes the elders’ cowardly silence.",
        "Study lens: How do legalism and deference to rank enable harm inside prestigious institutions?",
      ],
    },
    {
      title: "Yakṣa Praśna: Wisdom Under Loss",
      citation: "BORI Critical Edition · Araṇyakaparvan 3.297.60 (mbh:3.297.60)",
      visvarupaUrl: "https://visvarupa.pages.dev/explore/mahabharata/read/3.297?v=mbh:3.297.60",
      paragraphs: [
        "Beside a deadly forest pool where his four brothers lie unconscious, Yudhiṣṭhira answers the Yakṣa’s rapid-fire riddles about courage, companionship, knowledge, and what makes a person truly worthy.",
        "Key concept: dhairya and ānr̥śaṃsya (non-cruelty) — when asked which single brother to revive, Yudhiṣṭhira chooses Nakula out of fairness to his stepmother Mādrī rather than personal advantage.",
      ],
    },
    {
      title: "Udyogaparvan: Diplomacy Before War",
      citation: "BORI Critical Edition · Udyogaparvan (embassy for peace)",
      visvarupaUrl: "https://visvarupa.pages.dev/explore/mahabharata/read/6.24?v=mbh:6.24.47",
      paragraphs: [
        "Before weapons meet at Kurukṣetra, both sides send envoys—culminating in Kṛṣṇa’s request for just five villages to avert slaughter. Duryodhana’s refusal demonstrates how wounded pride turns compromise into catastrophe.",
        "Study lens: What separates principled firmness from destructive stubbornness in high-stakes negotiation?",
      ],
    },
    {
      title: "Bhīṣmaparvan: The Battlefield Dialogue",
      citation: "BORI Critical Edition · Bhīṣmaparvan 6.24.47 (mbh:6.24.47)",
      visvarupaUrl: "https://visvarupa.pages.dev/explore/mahabharata/read/6.24?v=mbh:6.24.47",
      paragraphs: [
        "Embedded inside Book 6 of the epic, the Bhagavad Gītā pauses the war on its opening morning as Arjuna confronts kinsmen, teachers, and grandsires across the line.",
        "Parallel to Gītā 2.47, Kṛṣṇa urges wholehearted action free of selfish clinging to fruits—warning equally against craving victory and hiding behind passive paralysis.",
      ],
    },
    {
      title: "Śāntiparvan: Dharma After Victory",
      citation: "BORI Critical Edition · Śāntiparvan 12.110.10 (mbh:12.110.10)",
      visvarupaUrl: "https://visvarupa.pages.dev/explore/mahabharata/read/12.110?v=mbh:12.110.10",
      paragraphs: [
        "The war ends in grief rather than triumph. On a bed of arrows, Bhīṣma delivers vast discourses on rājadharma (statecraft), āpad-dharma (crisis ethics), and truth—emphasizing that dharma shifts with context and must protect the vulnerable.",
        "Study note: Viśvarūpa cites the BORI Critical Edition by locus only because the electronic Sanskrit text is non-redistributable; use the link above to explore the canonical reader.",
      ],
    },
  ],
  ramayana: [
    {
      title: "Bālakāṇḍa: The Question of the Ideal Human",
      citation: "Southern Vulgate · Bālakāṇḍa 1.1.1 (vr:1.1.1)",
      visvarupaUrl: "https://visvarupa.pages.dev/explore/ramayana/read/1.1?v=vr:1.1.1",
      paragraphs: [
        "Vālmīki opens the epic by asking Nārada whether a single human being alive truly embodies virtue, courage, gratitude, truthfulness, and self-command. Nārada answers with the life of Rāma.",
        "Key concept: ādikāvya (“the first poem”) — ethical character explored through story, grief, and restraint rather than abstract treatise.",
      ],
    },
    {
      title: "Ayodhyākāṇḍa: The Binding Vow",
      citation: "Southern Vulgate · Ayodhyākāṇḍa 2.19.16 (vr:2.19.16)",
      visvarupaUrl: "https://visvarupa.pages.dev/explore/ramayana/read/2.19?v=vr:2.19.16",
      paragraphs: [
        "On the eve of coronation, Kaikeyī invokes two old boons granted by King Daśaratha—exiling Rāma for fourteen years and crowning Bharata. Rāma accepts without bitterness, treating his father’s pledged word as sacred trust.",
        "Study lens: When does keeping a costly promise preserve civic integrity, and when does it enable coercion?",
      ],
    },
    {
      title: "Ayodhyākāṇḍa: Daśaratha’s Remorse",
      citation: "Southern Vulgate · Ayodhyākāṇḍa 2.64.53 (vr:2.64.53)",
      visvarupaUrl: "https://visvarupa.pages.dev/explore/ramayana/read/2.64?v=vr:2.64.53",
      paragraphs: [
        "Dying of grief after Rāma’s departure, Daśaratha recalls accidentally killing a young ascetic while hunting in his youth and receiving the bereaved parents’ curse.",
        "Key concept: karma and unintended harm — the epic refuses to treat good intentions as erasing the lasting ripple effects of careless power.",
      ],
    },
    {
      title: "Araṇyakāṇḍa: Exile, Protection & Loss",
      citation: "Southern Vulgate · Araṇyakāṇḍa 3.49.1 (vr:3.49.1)",
      visvarupaUrl: "https://visvarupa.pages.dev/explore/ramayana/read/3.49?v=vr:3.49.1",
      paragraphs: [
        "Deep in the Daṇḍaka forest, exile strips away palace insulation. Rāma, Sītā, and Lakṣmaṇa face deception, ecological vulnerability, and the abduction of Sītā—testing whether royal dharma survives when no throne remains.",
        "Study lens: Notice how Sītā’s voice repeatedly questions both reckless violence and silent resignation.",
      ],
    },
    {
      title: "Kiṣkindhā & Sundara Kāṇḍa: Alliances & Courage",
      citation: "Southern Vulgate · Books 4–5 (Kiṣkindhākāṇḍa & Sundarakāṇḍa)",
      visvarupaUrl: "https://visvarupa.pages.dev/explore/ramayana/read/3.49?v=vr:3.49.1",
      paragraphs: [
        "Far from Ayodhyā, Rāma forges an alliance with Sugrīva and Hanumān—an episode marked by both deep friendship and morally contested choices such as the killing of Vālin. In Laṅkā, Hanumān demonstrates disciplined service (bhakti) and restraint.",
      ],
    },
    {
      title: "Yuddhakāṇḍa: Victory & Public Scrutiny",
      citation: "Southern Vulgate · Book 6 (Yuddhakāṇḍa)",
      visvarupaUrl: "https://visvarupa.pages.dev/explore/ramayana/read/1.1?v=vr:1.1.1",
      paragraphs: [
        "Rāvaṇa falls not from lack of learning or strength, but from arrogance refusing wise counsel from Vibhīṣaṇa and Mandodarī. Yet victory brings the epic’s hardest ethical reckoning: the tension between public rumor, royal reputation, and justice toward Sītā.",
        "Study note: Viśvarūpa links the IIT Kanpur Heritage loci with section-aligned public-domain English notes.",
      ],
    },
  ],
  vedas: [
    {
      title: "Ṛgveda 1.1: Agni & Reciprocity",
      citation: "Ṛgveda Saṃhitā · 1.1.1 (rv:1.1.1)",
      visvarupaUrl: "https://visvarupa.pages.dev/explore/vedas/read/1.1?v=rv:1.1.1",
      paragraphs: [
        "The oldest surviving Sanskrit hymn opens by praising Agni—the sacred fire—as priest, envoy, and mediator between human communities and the rhythms of the cosmos.",
        "Key concept: yajña (reciprocal offering) — flourishing depends on giving back to earth, fire, community, and future generations rather than pure extraction.",
      ],
    },
    {
      title: "Ṛta: Living Cosmic Order",
      citation: "Ṛgveda Saṃhitā · Core Vedic Concept",
      visvarupaUrl: "https://visvarupa.pages.dev/explore/vedas/read/1.1?v=rv:1.1.1",
      paragraphs: [
        "Before later formulations of dharma, Vedic hymns speak of ṛta: the intelligible order weaving together dawn, seasons, river courses, spoken truth (satya), and moral fidelity.",
        "Study lens: Notice how ecological balance and honesty are treated as two faces of one shared order.",
      ],
    },
    {
      title: "Two Birds on One Tree",
      citation: "Ṛgveda Saṃhitā · 1.164.20 (rv:1.164.20)",
      visvarupaUrl: "https://visvarupa.pages.dev/explore/vedas/read/1.164?v=rv:1.164.20",
      paragraphs: [
        "In Dīrghatamas’s great riddle hymn, two closely bound birds perch on the same tree: one eats the sweet fig while the other quietly watches without eating.",
        "Later Upaniṣads re-read this vivid image as the interplay between the engaged experiencer (jīva) and the calm witness awareness (ātman).",
      ],
    },
    {
      title: "Ekaṃ Sat: Truth Named in Many Ways",
      citation: "Ṛgveda Saṃhitā · 1.164.46 (rv:1.164.46)",
      visvarupaUrl: "https://visvarupa.pages.dev/explore/vedas/read/1.164?v=rv:1.164.46",
      paragraphs: [
        "“Ekaṃ sad viprā bahudhā vadanti” — the hymn reminds listeners that the underlying reality is one, though sages call it by many names (Indra, Mitra, Varuṇa, Agni, Mātariśvan).",
        "Study lens: How can pluralism honor distinct vocabularies without pretending real ethical disagreements vanish?",
      ],
    },
    {
      title: "Nāsadīya Sūkta: The Hymn of Wonder",
      citation: "Ṛgveda Saṃhitā · 10.129.1 (rv:10.129.1)",
      visvarupaUrl: "https://visvarupa.pages.dev/explore/vedas/read/10.129?v=rv:10.129.1",
      paragraphs: [
        "Long before dogma hardens, the Creation Hymn looks back to when neither being nor non-being existed, ending with astonishing epistemic humility: even the highest overseer in heaven may—or may not—know how it began.",
        "Key concept: wonder without forced certainty.",
      ],
    },
    {
      title: "From Hymn to Inquiry",
      citation: "Vedic Corpus Overview · Ṛg, Atharva & Yajur Saṃhitās",
      visvarupaUrl: "https://visvarupa.pages.dev/explore/vedas/read/10.129?v=rv:10.129.1",
      paragraphs: [
        "Across 18,366 verses in Viśvarūpa, the Saṃhitās span praise poetry, domestic prayers, healing incantations, cosmological riddles, and social ethics—laying the soil from which the Upaniṣads, Darśanas, and Gītā grow.",
      ],
    },
  ],
  upanishads: [
    {
      title: "Īśā Upaniṣad: Enjoy Without Grasping",
      citation: "Principal Upaniṣads · Īśā 1 (up:isha.1)",
      visvarupaUrl: "https://visvarupa.pages.dev/explore/upanishads/read/isha?v=up:isha.1",
      paragraphs: [
        "Opening with the insight that the whole changing universe is pervaded by a single living presence, the Īśā Upaniṣad draws an immediate ethical conclusion: enjoy life through renunciation, and do not covet what belongs to another.",
        "Key concept: tena tyaktena bhuñjīthāḥ — freedom from anxious hoarding without fleeing the world.",
      ],
    },
    {
      title: "Kaṭha Upaniṣad: Naciketas Questions Death",
      citation: "Principal Upaniṣads · Kaṭha 1.2.19 (up:katha.1.2.19)",
      visvarupaUrl:
        "https://visvarupa.pages.dev/explore/upanishads/read/katha.1.2?v=up:katha.1.2.19",
      paragraphs: [
        "Young Naciketas waits three nights at the house of Yama (Death) and refuses wealth or long life in exchange for understanding what endures beyond bodily loss.",
        "Yama teaches that neither killer nor slain grasps the enduring innermost self—a verse later echoed directly in Bhagavad Gītā 2.19.",
      ],
    },
    {
      title: "Chāndogya Upaniṣad: Salt in Water",
      citation: "Principal Upaniṣads · Chāndogya 6.8.7 (up:chandogya.6.8.7)",
      visvarupaUrl:
        "https://visvarupa.pages.dev/explore/upanishads/read/chandogya.6.8?v=up:chandogya.6.8.7",
      paragraphs: [
        "Through concrete experiments—dissolving salt in water, splitting a tiny banyan seed—Uddālaka Āruṇi guides his proud son Śvetaketu toward the quiet realization expressed in the refrain tat tvam asi (“you are that”).",
        "Study lens: Notice how dialogue and everyday metaphor replace top-down memorization.",
      ],
    },
    {
      title: "Bṛhadāraṇyaka: Knowing the Self Directly",
      citation: "Principal Upaniṣads · Bṛhadāraṇyaka 1.4.10 (up:brihadaranyaka.1.4.10)",
      visvarupaUrl:
        "https://visvarupa.pages.dev/explore/upanishads/read/brihadaranyaka.1.4?v=up:brihadaranyaka.1.4.10",
      paragraphs: [
        "The earliest and widest-ranging Upaniṣad proclaims ahaṃ brahmāsmi—pointing away from viewing oneself as a small, anxious outsider competing for status against a hostile universe.",
        "Its debates also include formidable women philosophers such as Gārgī Vācaknavī and Maitreyī pressing Yājñavalkya on ultimate questions.",
      ],
    },
    {
      title: "Śreyas vs. Preyas: Good vs. Pleasant",
      citation: "Principal Upaniṣads · Kaṭha Dialogue Framework",
      visvarupaUrl:
        "https://visvarupa.pages.dev/explore/upanishads/read/katha.1.2?v=up:katha.1.2.19",
      paragraphs: [
        "A central teaching of the Upaniṣads distinguishes śreyas (what genuinely nourishes long-term flourishing) from preyas (what flatters immediate appetite). Wisdom begins at the fork where both present themselves together.",
      ],
    },
    {
      title: "Dialogue Over Dogma",
      citation: "Thirteen Principal Upaniṣads · Study Summary",
      visvarupaUrl: "https://visvarupa.pages.dev/explore/upanishads/read/isha?v=up:isha.1",
      paragraphs: [
        "Meaning literally “sitting close beside,” the Upaniṣads preserve restless, questioning conversations between teachers, students, kings, and parents—inviting direct investigation rather than passive belief.",
      ],
    },
  ],
  "bhagavad-gita": [
    {
      title: "Ch. 1–2: Arjuna’s Grief & Crisis",
      citation: "Bhagavad Gītā · 2.19 (bg:2.19)",
      visvarupaUrl: "https://visvarupa.pages.dev/explore/bhagavad-gita/read/2?v=bg:2.19",
      paragraphs: [
        "Facing teachers, uncles, and cousins on the field of Kurukṣetra, Arjuna drops his bow in moral exhaustion. Kṛṣṇa begins by separating what passes from enduring conscious awareness (2.19, echoing Kaṭha Upaniṣad 1.2.19).",
        "Study lens: How do you distinguish compassionate steadiness from ignoring real human loss?",
      ],
    },
    {
      title: "Ch. 2.47: Action Without Clinging",
      citation: "Bhagavad Gītā · 2.47 (bg:2.47)",
      visvarupaUrl: "https://visvarupa.pages.dev/explore/bhagavad-gita/read/2?v=bg:2.47",
      paragraphs: [
        "Public-domain English (Swami Swarupananda, 1909): “Thy right is to work only; but never to the fruits thereof. Be thou not the producer of the fruits of (thy) actions; neither let thy attachment be towards inaction.”",
        "Key concept: niṣkāma karma — wholehearted effort freed from obsessive outcome-anxiety and equally guarded against laziness.",
      ],
    },
    {
      title: "Ch. 3: Why Inaction Is Not Neutral",
      citation: "Bhagavad Gītā · 3.19 (bg:3.19)",
      visvarupaUrl: "https://visvarupa.pages.dev/explore/bhagavad-gita/read/3?v=bg:3.19",
      paragraphs: [
        "Kṛṣṇa observes that no embodied being rests completely idle for even a moment. The true discipline is not abandoning work for private comfort, but performing required action steadily without selfish grasping.",
        "Study lens: Compare this with Marcus Aurelius on serving the common good in Meditations.",
      ],
    },
    {
      title: "Ch. 6 & 11: Steadiness & Vastness",
      citation: "Bhagavad Gītā · Chapters 6 & 11 (Viśvarūpa)",
      visvarupaUrl: "https://visvarupa.pages.dev/explore/bhagavad-gita/read/2?v=bg:2.47",
      paragraphs: [
        "Chapter 6 treats the restless mind as a friend when trained and an enemy when unexamined. Chapter 11 reveals the overwhelming cosmic form (viśvarūpa), shattering Arjuna’s belief that he alone controls history’s tide.",
      ],
    },
    {
      title: "Ch. 12–17: Three Paths & Three Guṇas",
      citation: "Bhagavad Gītā · Jñāna, Karma & Bhakti Yoga",
      visvarupaUrl: "https://visvarupa.pages.dev/explore/bhagavad-gita/read/3?v=bg:3.19",
      paragraphs: [
        "Rather than locking every temperament into one practice, the Gītā weaves together clear discernment (jñāna), disciplined service (karma), and loving devotion (bhakti)—mapping how sattva (clarity), rajas (restless drive), and tamas (inertia) color our choices.",
      ],
    },
    {
      title: "Ch. 18.66: Beyond Rule Anxiety",
      citation: "Bhagavad Gītā · 18.66 (bg:18.66)",
      visvarupaUrl: "https://visvarupa.pages.dev/explore/bhagavad-gita/read/18?v=bg:18.66",
      paragraphs: [
        "Closing the eighteen-chapter dialogue, Kṛṣṇa invites Arjuna to let go of anxious clinging to conflicting rules and act in grounded trust—then explicitly tells him to reflect fully and choose as he wishes.",
        "Study note: Use the Viśvarūpa link above to compare public-domain Swarupananda and Ganguli notes verse by verse.",
      ],
    },
  ],
  "devi-mahatmya": [
    {
      title: "Ch. 1: Illusion & Awakening",
      citation: "Mārkaṇḍeya Purāṇa · Devī Māhātmya 1.1 (dm:1.1)",
      visvarupaUrl: "https://visvarupa.pages.dev/explore/devi-mahatmya/read/1?v=dm:1.1",
      paragraphs: [
        "A deposed king (Suratha) and an exiled merchant (Samādhi) meet in a forest hermitage, baffled that they still grieve for families and kingdoms that betrayed them. The sage Medhas traces their trap to Mahāmāyā—binding attachment that narrows perception even in wise minds.",
      ],
    },
    {
      title: "Ch. 2: Unified Radiance",
      citation: "Mārkaṇḍeya Purāṇa · Devī Māhātmya 2.9 (dm:2.9)",
      visvarupaUrl: "https://visvarupa.pages.dev/explore/devi-mahatmya/read/2?v=dm:2.9",
      paragraphs: [
        "When the shape-shifting tyrant Mahiṣāsura overthrows the gods individually, their combined anger and radiance merge into a single fierce goddess, Durgā—symbolizing how scattered strengths must unite to confront systemic force.",
      ],
    },
    {
      title: "Ch. 3–4: Victory & Gratitude",
      citation: "Mārkaṇḍeya Purāṇa · Chapters 3–4 (Śakrādi Stuti)",
      visvarupaUrl: "https://visvarupa.pages.dev/explore/devi-mahatmya/read/2?v=dm:2.9",
      paragraphs: [
        "After the decisive battle against Mahiṣāsura, the gods’ hymn honors the goddess not merely as conqueror, but as modesty, compassion, wisdom, and refuge for the frightened.",
      ],
    },
    {
      title: "Ch. 5: Intelligence Within Every Being",
      citation: "Mārkaṇḍeya Purāṇa · Devī Māhātmya 5.14 (dm:5.14)",
      visvarupaUrl: "https://visvarupa.pages.dev/explore/devi-mahatmya/read/5?v=dm:5.14",
      paragraphs: [
        "In the celebrated Yā Devī Sarvabhūteṣu hymn, the gods bow to the goddess dwelling within all living beings as consciousness, intelligence (buddhi), hunger, patience, peace, and compassion.",
        "Study lens: How does recognizing shared intelligence inside every creature complicate demonizing opponents?",
      ],
    },
    {
      title: "Ch. 7–10: Multiplying Ego (Raktabīja)",
      citation: "Mārkaṇḍeya Purāṇa · Chapters 7–10 (Śumbha & Niśumbha)",
      visvarupaUrl: "https://visvarupa.pages.dev/explore/devi-mahatmya/read/5?v=dm:5.14",
      paragraphs: [
        "Each drop of the demon Raktabīja’s blood spawns a clone—an unforgettable allegory for grievances, lies, or resentments that multiply whenever met with reactive anger alone. Discernment must absorb the impulse before it reproduces.",
      ],
    },
    {
      title: "Ch. 11: Fierce Defense & Sustaining Care",
      citation: "Mārkaṇḍeya Purāṇa · Devī Māhātmya 11.3 (dm:11.3)",
      visvarupaUrl: "https://visvarupa.pages.dev/explore/devi-mahatmya/read/11?v=dm:11.3",
      paragraphs: [
        "The closing Nārāyaṇī Stuti unites fierce protection with nurturing continuity, honoring the goddess as the very foundation of earth, water, grain, and peaceful order.",
      ],
    },
  ],
  "kashmiri-shaivism": [
    {
      title: "Śiva Sūtras 1.1: Consciousness Is the Self",
      citation: "Trika Corpus · Śiva Sūtras 1.1 (ks:ss.1.1)",
      visvarupaUrl: "https://visvarupa.pages.dev/explore/kashmiri-shaivism/read/ss.1?v=ks:ss.1.1",
      paragraphs: [
        "“Caitanyam ātmā” — Vasugupta’s opening aphorism cuts past titles, bodies, and anxious social scripts to identify free, living consciousness itself as the true self.",
        "Unlike world-denying systems, Kashmir Śaivism celebrates everyday sensory experience as real expression rather than mere illusion.",
      ],
    },
    {
      title: "Śiva Sūtras 1.2: Contracted Knowledge as Bondage",
      citation: "Trika Corpus · Śiva Sūtras 1.2 (ks:ss.1.2)",
      visvarupaUrl: "https://visvarupa.pages.dev/explore/kashmiri-shaivism/read/ss.1?v=ks:ss.1.2",
      paragraphs: [
        "“Jñānaṃ bandhaḥ” — fragmentary, rigid conceptual knowledge binds awareness by shrinking reality into small, defensive boxes.",
        "Study lens: This critiques dogmatic rigidity and ego-driven certainty rather than rejecting careful empirical facts.",
      ],
    },
    {
      title: "Pratyabhijñāhṛdayam: Recognition, Not Escape",
      citation: "Trika Corpus · Pratyabhijñāhṛdayam 1 (ks:ph.1)",
      visvarupaUrl: "https://visvarupa.pages.dev/explore/kashmiri-shaivism/read/ph?v=ks:ph.1",
      paragraphs: [
        "Kṣemarāja opens his concise masterpiece by stating that autonomous consciousness (citi) is the creative cause of the universe’s unfolding.",
        "Key concept: pratyabhijñā (“recognition”) — discovering what was already present within experience instead of striving to leave the world behind.",
      ],
    },
    {
      title: "Spanda Kārikā: Dynamic Vibration",
      citation: "Trika Corpus · Spanda Kārikā 1.1 (ks:sk.1.1)",
      visvarupaUrl: "https://visvarupa.pages.dev/explore/kashmiri-shaivism/read/sk.1?v=ks:sk.1.1",
      paragraphs: [
        "Reality is not a dead slab or passive mirror: it pulses with spanda—subtle, continuous creative movement linking quiet awareness and everyday action.",
        "Study lens: Compare this embrace of movement with Stoic stillness or Patañjali’s calming of mental waves.",
      ],
    },
    {
      title: "Three Impurities (Malas)",
      citation: "Trika Corpus · Conceptual Framework",
      visvarupaUrl: "https://visvarupa.pages.dev/explore/kashmiri-shaivism/read/ss.1?v=ks:ss.1.2",
      paragraphs: [
        "Trika analyzes contraction through three layers: āṇava-mala (feeling inherently small or incomplete), māyīya-mala (seeing sharp separation between self and other), and kārma-mala (evaluating action purely by anxious self-interest).",
      ],
    },
    {
      title: "Everyday World as Classroom",
      citation: "Trika Corpus · Study Summary (322 verses in Viśvarūpa)",
      visvarupaUrl: "https://visvarupa.pages.dev/explore/kashmiri-shaivism/read/ph?v=ks:ph.1",
      paragraphs: [
        "By refusing to split spirit from ordinary life, Kashmir Śaivism challenges readers to meet work, grief, art, and conversation with spacious presence rather than retreat.",
      ],
    },
  ],
  "ashtavakra-gita": [
    {
      title: "Ch. 1.1: Janaka’s Three Blunt Questions",
      citation: "Aṣṭāvakra Gītā · 1.1 (ag:1.1)",
      visvarupaUrl: "https://visvarupa.pages.dev/explore/ashtavakra-gita/read/1?v=ag:1.1",
      paragraphs: [
        "King Janaka wastes no time on polite preliminaries: how is knowledge attained, how is liberation achieved, and how does dispassion arise?",
        "His directness sets the stark, uncluttered tone of this twenty-chapter non-dual dialogue.",
      ],
    },
    {
      title: "Ch. 1.11: Bound or Free",
      citation: "Aṣṭāvakra Gītā · 1.11 (ag:1.11)",
      visvarupaUrl: "https://visvarupa.pages.dev/explore/ashtavakra-gita/read/1?v=ag:1.11",
      paragraphs: [
        "Aṣṭāvakra responds with radical immediacy: whoever considers themselves bound remains bound, and whoever recognizes themselves as free is free—what the mind believes shapes its experience.",
        "Study caution: Inner framing should never trivialize material imprisonment, illness, or structural injustice.",
      ],
    },
    {
      title: "Ch. 2.1: Stunned Recognition",
      citation: "Aṣṭāvakra Gītā · 2.1 (ag:2.1)",
      visvarupaUrl: "https://visvarupa.pages.dev/explore/ashtavakra-gita/read/2?v=ag:2.1",
      paragraphs: [
        "Janaka responds with awe: quiet, stainless awareness was here all along, and only habitual misidentification kept him chasing distant attainment.",
        "Key concept: sākṣī (the witness) — noticing changing moods and thoughts without mistaking oneself for the storm.",
      ],
    },
    {
      title: "Ch. 4–10: Desire & Renunciation Re-examined",
      citation: "Aṣṭāvakra Gītā · Middle Chapters",
      visvarupaUrl: "https://visvarupa.pages.dev/explore/ashtavakra-gita/read/2?v=ag:2.1",
      paragraphs: [
        "Rather than preaching harsh asceticism, Aṣṭāvakra points out that anxiously trying to push desires away keeps the ego just as tightly bound as chasing them.",
      ],
    },
    {
      title: "Ch. 18.1: Beyond Compulsive Striving",
      citation: "Aṣṭāvakra Gītā · 18.1 (ag:18.1)",
      visvarupaUrl: "https://visvarupa.pages.dev/explore/ashtavakra-gita/read/18?v=ag:18.1",
      paragraphs: [
        "When clear understanding matures, compulsive self-improvement drops away like a waking dream—leaving calm responsiveness in place of frantic perfectionism.",
      ],
    },
    {
      title: "Radical Insight vs. Gradual Practice",
      citation: "Aṣṭāvakra Gītā · Comparative Study Note (298 verses)",
      visvarupaUrl: "https://visvarupa.pages.dev/explore/ashtavakra-gita/read/1?v=ag:1.11",
      paragraphs: [
        "Read alongside Patañjali’s Yoga Sūtras, the Aṣṭāvakra Gītā highlights a timeless philosophical divide: is freedom won gradually through disciplined habit, or recognized directly right where you stand?",
      ],
    },
  ],
  "yoga-sutras": [
    {
      title: "Samādhipāda 1.2: Quieting Mental Waves",
      citation: "Patañjali’s Yoga Sūtras · 1.2 (ys:1.2)",
      visvarupaUrl: "https://visvarupa.pages.dev/explore/yoga-sutras/read/1?v=ys:1.2",
      paragraphs: [
        "“Yogaś citta-vṛtti-nirodhaḥ” — Patañjali defines yoga as restraining the restless mind-stuff (citta) from twisting into reactive mental waves (vṛttis).",
        "Translators debate whether nirodha means silencing thought altogether or watching thoughts without being hijacked by them.",
      ],
    },
    {
      title: "Samādhipāda 1.12: Practice & Letting Go",
      citation: "Patañjali’s Yoga Sūtras · 1.12 (ys:1.12)",
      visvarupaUrl: "https://visvarupa.pages.dev/explore/yoga-sutras/read/1?v=ys:1.12",
      paragraphs: [
        "Steadiness comes from two paired disciplines: patient, repeated practice (abhyāsa) and non-attachment to craving outcomes (vairāgya).",
        "Practice alone hardens into perfectionism; letting go alone drifts into apathy. Both belong together.",
      ],
    },
    {
      title: "Samādhipāda 1.33: Social Clarity",
      citation: "Patañjali’s Yoga Sūtras · 1.33 (ys:1.33)",
      visvarupaUrl: "https://visvarupa.pages.dev/explore/yoga-sutras/read/1?v=ys:1.33",
      paragraphs: [
        "Patañjali grounds mental clarity in four everyday social attitudes: friendliness (maitrī) toward the happy, compassion (karuṇā) for the suffering, joy (muditā) for the virtuous, and equanimity (upekṣā) toward the harmful.",
        "Study lens: Where does calm equanimity protect clarity, and where does it risk excusing repeated harm?",
      ],
    },
    {
      title: "Sādhanapāda 2.29: The Eight Limbs",
      citation: "Patañjali’s Yoga Sūtras · 2.29 (ys:2.29)",
      visvarupaUrl: "https://visvarupa.pages.dev/explore/yoga-sutras/read/2?v=ys:2.29",
      paragraphs: [
        "The eight-limbed path (aṣṭāṅga) starts not with physical posture (āsana), but with ethical restraints toward others (yamas: non-harm, honesty, non-stealing, restraint, non-grasping) and personal observances (niyamas).",
      ],
    },
    {
      title: "The Five Kleśas (Sources of Affliction)",
      citation: "Patañjali’s Yoga Sūtras · Sādhanapāda Overview",
      visvarupaUrl: "https://visvarupa.pages.dev/explore/yoga-sutras/read/2?v=ys:2.29",
      paragraphs: [
        "Book 2 diagnoses suffering through five linked patterns: misperception (avidyā), rigid ego-identification (asmitā), craving (rāga), aversion (dveṣa), and clinging fear of loss (abhiniveśa).",
      ],
    },
    {
      title: "From Reactive Habit to Clear Presence",
      citation: "Patañjali’s Yoga Sūtras · Study Summary (195 sūtras)",
      visvarupaUrl: "https://visvarupa.pages.dev/explore/yoga-sutras/read/1?v=ys:1.12",
      paragraphs: [
        "Read alongside Vivekananda’s public-domain commentary linked on Viśvarūpa, Patañjali offers a practical psychology of attention—asking whether calm ethics and inner steadiness can sustain one another in ordinary life.",
      ],
    },
  ],
};

export function getBookStory(bookId: string): StoryPage[] | undefined {
  if (Object.hasOwn(sacredStudyGuides, bookId)) {
    return sacredStudyGuides[bookId].map((page) => ({
      ...page,
      sourceKind: "sacred-study-guide" as const,
    }));
  }
  if (!Object.hasOwn(companionStories, bookId)) return undefined;
  return companionStories[bookId]
    .trim()
    .split("\n")
    .map((line) => {
      const separator = line.indexOf(" | ");
      return {
        title: line.slice(0, separator),
        sourceKind: "companion-story" as const,
        paragraphs: line.slice(separator + 3).split(" || "),
      };
    });
}

export interface StoryPage {
  title: string;
  text: string;
}

// Original companion fiction. Each line is a short reading page.
const stories: Record<string, string> = {
  "pride-and-prejudice": `
The wrong invitation | At the midsummer supper, Iris saw the new surveyor refuse a dance. By dessert she had decided he considered the whole village beneath him.
A familiar voice | A popular neighbor told her the surveyor had taken land from his aunt. Iris repeated the story before asking how he knew.
A measured reply | When she confronted the surveyor, he offered to show her a map rather than defend himself in front of the crowd.
Ink at the boundary | The map placed the disputed field inside a public footpath. It also showed a correction in the surveyor's own hand.
Another mistake | Iris assumed the correction proved he had cheated. The clerk showed her an earlier survey that put the boundary a full yard farther inward.
The refused dance | At the next supper the surveyor stood near the door again. This time Iris noticed he had come to guide his father home.
Good intentions | He admitted his curt refusal had sounded scornful. He had thought explaining himself would embarrass his father.
The popular account | The neighbor confessed he had heard only his aunt's account. He was relieved Iris had discovered more and annoyed she meant to say so.
A second invitation | Iris asked the surveyor to walk the disputed path with her. The conversation went better once neither of them had an audience.
A better question | Iris could forgive a mistaken impression. She wondered how many other judgments she kept because changing them would cost her standing.
`,
  "on-liberty": `
The notice on the wall | On market morning, the town council posted a notice banning the odd songs Mina sang at her fruit stall. Several neighbors found them offensive.
A petition | The florist collected signatures in support of the ban. When Mina asked what the songs had damaged, he said they made the square feel unfamiliar.
An uneasy ally | Ravi disliked the songs too, but he offered Mina the blank back of the petition to write down her objections.
The first complaint | A nurse brought a different complaint: the singing drowned out instructions at the neighboring vaccination tent. Mina offered to move farther away.
Drawing a line | The council's chair proposed a volume rule that would apply to everyone. The florist insisted Mina's words were the real problem.
The missing argument | At the hearing, a shopkeeper admitted she had stopped defending Mina because customers had threatened to boycott her shop.
A quiet square | Mina obeyed the ban for a week. The square was calmer, but nobody dared perform a new song at the festival auditions.
An experiment | The town tried a distance and volume rule around the clinic. Mina's stall reopened, and the nurses could give instructions in peace.
The song returns | One customer still crossed the street whenever Mina sang. Another stopped to ask why the song used such an unfamiliar scale.
The unfinished rule | The council kept the noise rule. Mina kept asking who should decide when discomfort becomes a harm that justifies stopping someone.
`,
  "frankenstein": `
The glass wing | At the university greenhouse, Eda released a mechanical pollinator that could learn the scent of any flowering plant in a single afternoon.
First flight | By dusk the device had found blossoms beyond the marked plots. Its partner units followed, sharing the new routes as designed.
A successful result | The research director asked Eda to prepare a victory announcement. She spent the evening reading complaints from gardeners whose seed stock had been mixed.
An empty budget | Keeping the units in service meant monitoring their paths for years. The grant had paid for invention and a single demonstration.
What was promised | Eda had told growers the system could adapt to their needs. She had never asked them how it should respond when their needs conflicted.
The fastest solution | A colleague suggested shutting all the units down. Growers who had already lost wild pollinators said an abrupt stop would ruin the next harvest.
A new obligation | Eda invited growers to draw their own boundaries on a shared map. They disagreed over which fields should receive the few reliable units.
The public record | She published the complaints beside the performance figures. The director called the report unfair and the growers called it the first useful thing she had written.
A smaller invention | The revised units worked within agreed plots and returned every evening for inspection. They were less impressive at demonstrations and more useful in fields.
After the applause | When a younger researcher proposed another release, Eda asked who would answer the complaints after the announcement had been forgotten.
`,
  "meditations": `
Before the crossing | The morning ferry broke down. Lena, who was due at an interview across the river, watched the departure board go blank.
The lost hour | She rehearsed angry speeches for the captain until a deckhand explained that he had spent the night helping repair the engine.
One useful call | Lena sent the interviewer the ferry notice and offered to speak by phone. The message sat unread.
A smaller choice | An older passenger had nowhere to sit. Lena moved her bag and shared the bench, though she still felt the morning slipping away.
The rumor | Someone claimed a rival ferry was coming. Lena checked the operator's board before joining the rush down the pier.
A bad afternoon | The interviewer's reply arrived late. The panel had moved on. Lena could acknowledge the loss without accepting her first thought that everything was ruined.
What remains | The deckhand needed the waiting passengers' email addresses to process refunds. Lena made a list and read the names back carefully.
Another judgment | At home she asked whether she had acted poorly or simply met bad luck. Part of her frustration belonged to each.
A second application | She applied again the following week. She also left early enough to take the bridge if the ferry failed.
An ordinary discipline | The next engine failure still upset her. She noticed sooner how much of the morning depended on what she did with that feeling.
`,
  "jane-eyre": `
The spare room | When the print shop closed, Tessa accepted a room above her employer's house. The keys felt like safety until the employer began deciding when she could leave.
An offer | A letter arrived offering Tessa work in another town. Her employer proposed a better salary if she gave up the correspondence course that had qualified her.
A place at the table | Tessa had grown to love the household, including the employer's brother, who set a place for her even on the busiest days.
A condition | He asked her to stay, but assumed she would continue helping with the house. Tessa asked what would happen when her work took her elsewhere.
The narrow answer | He said she could do as she wished after the family was settled. Nobody could tell her when that would be.
Outside employment | Tessa took the new job and rented a small room with a window facing a bakery. The money barely covered her expenses.
Letters | She kept writing to the family, leaving out the sentence she most often wanted to send: I miss you enough to give this up.
An invitation back | Months later the brother visited and asked to share a place nearer her work. This time he brought a budget and a list of chores.
A wager | Tessa agreed to discuss it, knowing an agreement could fail. She kept the lease on her room until both of them had tested their promises.
Terms of belonging | When a friend asked whether leaving had saved the relationship, Tessa said it had first made it possible to discover what the relationship was.
`,
  "walden": `
The extra shift | Arun signed up for overtime to replace a perfectly usable bicycle. The new model had become a measure of how well he thought he was doing.
A borrowed season | Instead of buying it, he took an offer to stay in a neighbor's garden cottage for the summer and recorded what he spent.
The true bill | He had counted the bicycle's price in money. His timesheet showed the evenings it would take from him.
Rain on the roof | A leak reminded Arun that simplicity came with maintenance. He paid a roofer and helped clear the gutter.
Company | Friends visited less often once he stopped meeting them in restaurants. One arrived with bread and stayed until the stars came out.
An invisible favor | Arun realized his low rent meant the neighbor was absorbing costs he could not see. They drew up a fairer agreement.
Time to notice | With fewer shifts he learned when the bats left the garden and which plants survived the dry weeks without watering.
What did not disappear | Financial worry still followed him. A doctor's bill could wipe out the savings that made the arrangement possible.
Back in town | He returned to his flat when the summer ended. He kept a spending and time ledger rather than trying to recreate the cottage.
A better purchase | When the old bicycle finally wore out, Arun replaced it. He chose the one that would take him where he wanted while leaving him time to go.
`,
  "the-time-machine": `
The last platform | Imani tested a transit simulator that let city planners walk through the neighborhoods their projects might produce fifty years later.
A perfect commute | In the first future, trains ran every minute and passengers hardly looked up. The station exits led into identical shopping concourses.
Under the floor | A service lift took Imani below the platform. Workers changed filters while the train company's public display claimed the system ran itself.
The other timetable | They could operate any train but could not afford the fare home. Their own shuttle ran twice a night.
One setting | Imani changed the rent controls and ran the simulation again. The rich district kept its trains; the surrounding factories shut their sidings.
A concealed choice | The model rewarded travel speed without asking who could choose where to live. Many of its confident predictions were decisions in disguise.
An old solution | A maintenance worker showed Imani the stairs nobody had rebuilt since the old station closed. Those stairs cut the journey more than the automated walkway did.
The public trial | Imani invited residents to walk through the futures with her. The first questions were about childcare, emergency exits, and who owned the station land.
Back to planning | Instead of selling the fastest future, her team proposed a slower network with fare guarantees and paid maintenance apprenticeships.
The next forecast | The new version improved the speed score by less. Imani asked everyone to spend another minute looking at whose day had become shorter.
`,
  "little-women": `
Two tickets | Suri won places for two storytellers at a summer residency. At breakfast her sister asked who would run their mother's market stall while she was away.
A useful daughter | The family expected Suri to say she could wait another year. She had done so when her brother needed help with exams.
The other place | Her cousin Pavi wanted to apply for the second ticket but had never read her stories aloud. Suri invited her to practice after work.
A tired household | Their mother said she could manage alone. On Thursday she took a second dose of pain medicine to keep standing through the afternoon.
Taking turns | The siblings tried sharing the stall. The first roster collapsed because they put every difficult shift next to Suri's name.
Naming work | They wrote down the shopping, bookkeeping, and packing as well as the hours at the counter. The duties looked different once everyone could see them.
Less than perfect | The family hired a neighbor for one day a week. That reduced their earnings, but it left enough time for everybody to take a turn.
A farewell story | At the station Pavi handed Suri a short piece about the stall. Its main character was an aunt who had always seemed quiet.
Short letters | They sent home letters from the residency. Their brother sent back stories about customers whose names he had finally learned.
Room for both | Suri returned proud of the finished manuscript and grateful for the stall. She wanted each of them to have something worth coming back from.
`,
  "the-republic": `
The school vote | A new school allocated club budgets by student vote. The largest club won nearly everything, and its captain called the result fair.
The repair queue | The science club could not replace a broken water pump. Its members asked whether voting measured need or simply counted friends.
The expert plan | A teacher suggested giving scientists control of all equipment spending. The drama students pointed out that experts disagreed about a stage's worth.
A powerful student | The captain heard that next year his club might lose. For the first time he said rules ought to protect clubs with few members.
The shared ledger | The students posted every request and its reasons. Some requests were necessities and some were generous guesses about what would be pleasant.
Three instincts | Mira wanted the bell repaired, resented a rival's proposal, and liked voting for her friends. She was surprised to find all three motives operating at once.
A new rule | The school guaranteed basic supplies, reserved money for small clubs, and let students vote on what remained.
The attractive exception | Mira's own club asked for special treatment. She saw how quickly she could explain away the rule she had helped write.
An open hearing | Her club lost the appeal after a transparent hearing. Mira disliked the decision and understood why her earlier self would have supported it.
The city inside | When the captain asked whether the scheme had made them just, Mira wondered how it would hold up when fairness asked more of them than a lost vote.
`,
  "dracula": `
The silent bell | In a fishing port, the warning bell rang at an hour when the harbor was empty. The keeper wrote down the time and said nothing.
A lost hour | The night nurse recorded an unusual cluster of fainting spells. The harbor office dismissed them as details from somebody else's department.
Three notebooks | Alia laid the keeper's log beside the nurse's forms and a repair ledger. Each recorded an anomaly within the same ten minutes.
An easy culprit | The harbor chief blamed a new deckhand whose name appeared nearby. Alia asked why the pattern had begun before he arrived.
The shared table | The crew met at the bakery after closing. A retired engineer recognized the name of a ventilation duct they had never thought to inspect.
Two attempts | The keeper checked the bell first and found nothing. The nurse persuaded him to repeat the check while she recorded the change in the infirmary.
An empty warehouse | The disconnected duct led to a cold storage room. A faulty pressure valve explained the bell and the dangerous air flow.
The urgent repair | The engineer knew what to fix, the deckhand could reach the vent, and the nurse knew which rooms to clear. Any one of them would have missed something.
Morning account | They filed one report with every contributor named. The harbor chief signed it and revised the rule that had kept logs separate.
What was monstrous | In daylight the warehouse looked ordinary. Alia kept thinking about how close each person had come to believing the others' accounts were irrelevant.
`,
  "the-great-gatsby": `
A view across the water | Felix rented a roof overlooking the old harbor. He hung lights bright enough for Mara to see from the house where they had once rehearsed.
Guest list | His guests assumed he was celebrating a sale. He only remembered whether anyone had seen Mara near the stairs.
An old song | The band played the tune they used to practice. Felix corrected the tempo until even the singer could feel it belonged to somebody else's evening.
The cost of entry | A friend who had helped paint the roof arrived in work clothes. The doorman pointed toward the service stairs.
The visit | Mara eventually came. She admired the view, drank a glass of water, and talked warmly about the ordinary life she had built elsewhere.
The wrong gift | Felix offered to buy back their former rehearsal room. Mara asked what he expected her to do after he handed her the key.
A light goes out | By midnight one string of bulbs failed. In the darkness the harbor looked more like the place they had known than it had under all the lights.
The unpaid work | Collecting the receipts, Felix saw the wages he owed to people scarcely visible in his memory of the party.
The actual past | His friend reminded him they used to leave rehearsals angry with one another. Felix had kept the music and edited out the arguments.
A plain invitation | He paid the workers and invited his friend for coffee on a weekday. The harbor was still there when nobody was looking at him.
`,
  "a-room-of-ones-own": `
Seven minutes | Noor drafted stories on the bus between a cleaning job and her father's shop. She could usually write seven uninterrupted minutes.
A kind remark | A customer told her serious writers found time no matter what. Later he returned home to a study his family kept quiet.
The borrowed desk | The library gave Noor a desk on Tuesdays. A heating fault moved the reading group into the same room.
Measuring the interruptions | Noor wrote down every place she stopped. By the third Tuesday she could see how much work it took just to find her place again.
A modest grant | The librarian offered a small stipend for a local writing project. With it, Noor bought one afternoon of cover at the shop.
The first blank hour | On the first free afternoon she wrote almost nothing. Her thoughts were so used to rushing that they took time to settle.
The space between drafts | By the second month she could revise a scene instead of beginning it from scratch whenever someone interrupted.
Access | A friend asked why the room locked at six when shift workers could use it only after seven. Noor helped ask for longer hours.
Her name in print | When the story appeared, the customer congratulated Noor on her discipline. She thanked the people who had made that discipline practicable.
A continuing expense | The grant ended. The library found money to keep the room open, and Noor wondered how many stories depended on a line in a budget.
`,
  "the-silent-patient": `
The locked studio | An artist named Bea left her residency without a word. The curator invited a journalist to tell the story behind her empty room.
A convenient account | Staff said Bea disliked criticism. The journalist saw how neatly the explanation turned every reported insult into evidence against her.
What the records show | Bea had requested access to the supply cupboard three times. Her notes said nothing about the portrait everyone wanted to discuss.
The curator's script | The curator asked to read the story before publication. He wanted his efforts to support Bea to appear near the top.
The delivery driver | A driver remembered Bea patiently explaining how to wrap large paintings. She had spoken freely when she had a reason and knew who was listening.
Another reason | The journalist found a spreadsheet showing the residency's artists were charged for supplies they had been promised for free.
A correction | The first draft interpreted the empty room as a symptom. The evidence supported a less dramatic story about a deliberate departure.
An unanswered letter | Bea declined an interview. She asked the journalist to verify the charges and leave her personal history alone.
The opening | The curator read the published piece in a room filled with Bea's paintings. The wall text no longer explained what she had been thinking.
A private person | The journalist never learned all of Bea's reasons. Publishing a narrower account made room for something the widest speculation had crowded out: her choice.
`,
  "none-of-this-is-true": `
A borrowed microphone | Lio started a local radio series where strangers could correct a story people regularly told about them.
The first recording | Amara said an old friend had sabotaged her shop. She told it fluently, and the account sounded complete.
Two invitations | Lio invited the friend to talk. Amara mentioned the appointment online before the friend had decided whether to attend.
A different chronology | When the friend agreed, her receipts gave different dates for two crucial events. Both women sounded equally sure of themselves.
The missing week | A repair technician remembered the week neither account covered. The shop's sign had been taken down for rewiring, not as a public accusation.
The winning edit | A producer demonstrated how removing one question made the friend sound evasive. The edited clip would travel farther than the full exchange.
An anxious listener | Lio tried the draft on someone who knew neither woman. The listener invented a motive for each before the first advertisement.
Putting back the question | Lio restored the pauses and read out what the surviving evidence could establish. The episode became harder to summarize.
Their separate replies | One woman thanked Lio for the result. The other said he had hidden the truth by making everything sound uncertain.
Next week's form | The next guest could approve quotations, and the audience could see corrections. Lio kept asking how much power that left with the person holding the microphone.
`,
  "the-god-of-the-woods": `
An empty place | A volunteer named Ellis vanished during a mountain cleanup. The organizer blamed a visitor who had argued with Ellis the night before.
The official route | A map showed two paths, though the owner of a nearby lodge used a third to reach his private spring.
Old instructions | The maintenance staff had been warned against mentioning the private path to guests. A cleaner drew its entrance in pencil.
What counts as missing | Ellis had been checking drainage below the spring. The organizer had removed that assignment from the record after the alarm.
An older incident | Years earlier a worker had slipped in the same place. The lodge paid for his care after requiring him to leave the job.
The quieter witness | A teenager remembered Ellis borrowing a measuring tape. He had kept quiet because the lodge paid his father's wages.
Beyond the fence | The searchers found Ellis hurt beside a fallen culvert. The supposedly private path was where much of the town's water entered the valley.
After rescue | The organizer expected relief to end the questions. The cleaners and maintenance staff arrived at the debrief together.
One map for everyone | The next edition showed the third path and its risks. Workers received authority to close it after storms.
The part left hidden | Ellis recovered. The town still had to decide how many apparently private arrangements affected everyone downstream.
`,
  "project-hail-mary": `
The cloud chamber | A storm knocked out the power between two remote seed vaults. The northern vault had warmth, and the southern vault had an intact cooling circuit.
A first signal | Each engineer could only see the other's pressure readings through an aging telemetry link. Sol changed her pressure in a pattern she hoped looked intentional.
One shared number | The other engineer copied the rhythm and then added a pulse. They devised a way to count time without agreeing whose clock was correct.
A false translation | Sol mistook a low reading for a request to open a valve. The sudden temperature drop taught them both to confirm commands in pairs.
A workable model | They drew the connecting pipe from its measured response. What looked useless on one side could feed the other under a different pressure.
A difficult exchange | Combining the systems meant risking the backup each side had been saving for itself. The lowest readings gave them little time to decide.
Signal confirmed | The southern engineer repeated the instruction twice before Sol opened her valve. A low hiss traveled through the joining pipe.
Life on both sides | Temperatures steadied. Both vaults had lost a few trays and recovered most of what they were established to protect.
The engineers meet | Weeks later Sol met her counterpart at the thawing service gate. They recognized each other first by the habit of counting before answering.
A shared reserve | The rebuilt vaults kept a line between them and added a common set of controls. The connection became part of their safety plan.
`,
  "dark-matter": `
The response window | Val received a copy of a recording she had erased years ago. In it she had accepted an orchestra job that would have taken her abroad.
A second tape | Another recording showed her declining the same job. Both began with her real voice and diverged halfway through a breath.
A better room | She arranged to meet a musician from the imagined future. He described beautiful tours and the long evenings when touring had become work.
In the kitchen | Val's partner asked what she was looking for in these recordings. Val said she wanted to know which choice had been the real one.
An awkward answer | Their daughter overheard and asked whether wanting another life meant Val wanted her gone. Val sat down rather than answering from the doorway.
What an identity costs | Val tried rehearsing with the traveling orchestra for a week. None of their shared history helped them understand how she played.
The third idea | A friend suggested she teach and perform locally. The possibility had seemed too small while she was weighing two grand versions of her life.
The empty cases | Val boxed the recordings. She kept a recent rehearsal where the whole group could be heard finding its tempo.
Three truthful answers | She had wanted the job, loved the life she built, and still wanted more time for music. Each statement stood.
A live recording | At her next concert, Val asked her family to sit close to the stage. She was making something she could remember without needing to compare it.
`,
  "this-is-how-you-lose-the-time-war": `
Fifteen seconds | Two orchard cooperatives competed for a limited water release. One irrigation engineer secretly left an extra fifteen seconds in the other side's schedule.
Small returns | A spreadsheet came back with a better formula. Neither engineer signed the note, but both recognized its careful attention to waste.
A shared language | They began leaving explanations beside each altered line. The comments started with numbers and gradually made room for what they each stood to lose.
The order | Their managers demanded more water for their own orchards. Each engineer was asked to treat the old calibration notes as evidence of theft.
What was learned | They used the notes to estimate how long roots could survive without water. The trees did not recognize the political boundary.
A public choice | One engineer published the whole record. The other added her name before either side could blame a single member of staff.
A hard reckoning | Growers were furious about the unauthorized changes. Some understood the arithmetic only after the engineers walked them through the dead rows.
A dry month | The cooperatives agreed to try shared scheduling. The engineers lost their authority to change the release times without approval.
The longer answer | The north orchard sent fruit to the south at the end of the season. Its owners attached a copy of the new reservoir agreement.
A line that stays | The engineers kept annotating it together. Their colleagues found the comments oddly tender for an agreement denominated in liters.
`,
  "normal-people": `
After class | Isa and Leon conversed easily while waiting for the evening bus. In daylight they rarely greeted one another outside the classroom.
A crowded room | At a party Leon failed to save Isa a seat. He assumed she had chosen to stand with people from the debating club.
Easy stories | Isa decided he was ashamed of her; Leon decided he was in her way. Both found it easier to tell friends than talk on the bus.
Different maps | At the city college Isa had introductions in nearly every department. Leon could explain any assignment and did not know whom to ask about a rent deposit.
The borrowed money | Isa offered a loan without asking how much he needed. Leon heard reassurance and judgment in the same suggestion.
Broken contact | They stopped messaging after a reply arrived too late. Each had spent the delay designing a reason the other person must have intended it.
A smaller truth | Returning home for a wedding, Leon said he had been frightened to ask for help. Isa said how much she had wanted him to ask.
The new habit | They began repeating back what they thought a difficult remark meant. Sometimes the repetition showed them what had never been said.
An attractive offer | Isa was offered work far away. Leon asked what she wanted before telling her what he wanted.
The time between | They let the next bus go while they talked. Neither could promise a painless decision, but both could hear the real one taking shape.
`,
  "the-loneliness-of-sonia-and-sunny": `
A remembered address | Dev and Lina met while searching a municipal archive for houses their families had left before either of them was born.
Two departures | Her grandmother had described a hurried walk to the station. His grandfather always called the move an opportunity.
A disputed photograph | They disagreed over whether an unfamiliar face in a photograph belonged to either family. For a week, the argument substituted for talking about why they cared.
The translation | A note underneath named a neighbor who had lent the family a cart. Neither family's official account mentioned her.
Two kitchens | Dev visited Lina's relatives and learned to stop answering every question as if it were an accusation. Lina helped his uncle sort the letters he had kept.
A complicated return | The old houses were occupied. Their present residents welcomed the visitors and asked them to stop people treating the street like an exhibition.
A place of their own | In a cafe nearby, Dev admitted he had hoped the trip would tell him where to settle. Lina wanted to visit again without making the city answer that.
The photographs go back | They made the archive a copy of the neighbor's note. Dev brought his grandfather a picture of the busy street as it looked today.
An uneven friendship | They kept calling from different cities. Some days one of them just needed to hear another person making dinner.
What is carried | Lina added a new address to the household book. She left the old ones legible.
`,
  "dating-dr-dil": `
Five introductions | Nila's relatives arranged a series of introductions at the community kitchen. She accepted because she wanted the kitchen's lease renewed.
The rival plan | Amar wanted a cooking school in the same building. He regarded promises as useful only when somebody wrote down what they would cost.
An assigned partnership | The committee paired Nila and Amar to design a fundraiser. Their meeting notes read as if they were planning two different evenings.
A useful rule | Nila asked him to check every decision with the volunteers who would carry it out. Amar asked her to budget for the hours they were donating.
The first rehearsal | Their carefully priced menu fell flat. An elder showed them a simpler dish everybody knew how to make in a crowd.
An affectionate quarrel | Amar told Nila he liked how she expected things to fit together. She suggested he could show affection more directly than by adjusting her spreadsheet.
A public misunderstanding | A relative announced that the two had settled their future. Nila and Amar agreed to correct the announcement together.
After closing | The fundraiser covered six months of rent. They spent the following evening doing dishes with everyone who had made it work.
A first date | Instead of converting the evening into another committee meeting, they booked a table and paid someone else to cook.
Room for disagreement | Their plans still differed. Both now understood there was a difference between supporting a household and designing it on someone else's behalf.
`,
  "yellowface": `
The missing byline | Ben was invited to turn a neighborhood theater's workshop recordings into an article. The editor asked how much of the project he could claim as his own.
A marketable speaker | The editor suggested using a pen name that implied Ben grew up in the neighborhood. Ben heard an offer of access and decided to call it marketing.
Borrowed detail | At the workshop a performer had described a family's eviction. Ben used the detail to give his article a clearer ending.
Quick recognition | Readers praised the specificity. One asked how Ben had obtained the family's permission, and he offered an explanation about interviews in general.
A visible gap | At a public reading, the performer recognized her story. Ben recognized how much of his confident authority depended on her sitting quietly.
The clearest account | She asked to see the original workshop agreement. It allowed internal recordings, not publication.
A share of the work | The theater proposed a revised article with shared authorship and a payment. The editor said the piece would lose the clean account of how it came to be.
An unromantic agreement | Ben withdrew the published version. The performer kept the right to decide which parts of the material could appear again.
New work | Their eventual collaboration was narrower and more accurate. Its masthead was crowded, and everybody on it could explain what they had contributed.
Who was invited | When the publisher offered another commission, Ben asked which storytellers were being paid to pitch and which had merely been asked to provide material.
`,
  "midnight-at-malabar-house": `
The canceled ledger | During a city archive move, clerk Meera discovered a packet of compensation claims missing from its box. A supervisor warned her against disturbing a completed audit.
An easy explanation | The transfer team blamed a clerk recently hired from outside the city. Meera's receipt book showed the packet had been checked out earlier.
The unlabeled door | One signature led to a storage room used for official visits. It held portraits, refreshments, and a cabinet nobody had inventoried.
A reluctant witness | An attendant remembered hearing officials discuss the claims. He had not written it down because nobody had asked him to speak.
The ordinary clue | All the missing forms mentioned one contractor. A stamped envelope showed the contractor had appealed its fines without telling the applicants.
A narrow mandate | Meera was permitted to recover the packet. The deputy told her explicitly that assigning blame belonged to a different office.
Two records | She returned the forms to their box and entered the actual checkout sequence in the public register. The deputy could no longer treat the sequence as an internal rumor.
The difficult interview | Each official described a minor exception to standard procedure. In order, the exceptions added up to a system that stranded the claims.
A modest result | The city reopened the claims and took the attendant's statement. Most newspapers treated it as an administrative repair.
The city remembers | Meera taught the new clerk how to check the register. Together they wrote down exactly who could borrow a file.
`,
  "club-you-to-death": `
The trophy case | A private tennis club discovered its founder's trophy missing. The committee demanded an answer before the weekend open house.
Members only | Niki, the club's new administrator, learned that six members held cabinet keys. The committee asked her to start with the cleaning staff anyway.
A list of favors | The club lent equipment and rooms through unwritten favors. On paper, nobody had borrowed the trophy.
The rehearsal | A junior coach remembered a photo session involving the founder's grandson. The coach had been told to forget about the booking.
What an object proves | Niki found the trophy in a furniture repair shop. A private customer had requested that a name be removed before the anniversary.
An awkward inscription | The name belonged to a woman whose years running the club had been reduced to a single mention in the official history.
An official story | The grandson defended the alteration as making the display simpler. Niki asked whose memory had made the old label complicated.
A packed meeting | The staff presented their own annotated history. Members found out how much of their cherished club had run on people excluded from the annual photograph.
The repaired trophy | The inscription stayed. The new display listed the staff who had kept records and invited them to explain it themselves.
Opening day | Visitors came for the courts and lingered by the case. Niki posted a new register where every borrower signed under the same rule.
`,
  "mahabharata": `
The water compact | Two branches of a family inherited neighboring farms and one reservoir. A spring flood washed away the marker dividing their land.
The old promise | An aunt had promised each branch first access under different circumstances. Both kept a written copy and hoped the other had forgotten.
An open gate | A young farmer opened the gate for wilting crops. The other branch called the act theft and stopped sharing tools.
What can be won | A broker proposed selling the gate and leaving whoever bought it to settle the fight. Both families could win cash and lose the water.
The youngest voice | Kavi asked who had paid to repair the reservoir before the farms were divided. The answer named three workers who had inherited nothing.
The cost of a gesture | One cousin offered to surrender his claim. The others said his pledge sounded noble because he had enough money to buy his way around it.
The first agreement | They reserved water for drinking and counted the remaining supply together. Dividing it fairly still meant some crops would fail.
An honest harvest | Kavi's branch lost more grain than expected. The other helped collect it, despite arguing that they owed no further concession.
What survives | The branches kept separate farms. They met once a month about the reservoir and again when the figures were hard to accept.
A place for doubt | Kavi kept both promises in the record, with an account of the damage they had done when each family insisted on only its own.
`,
  "ramayana": `
The borrowed promise | A district steward promised the village council that her daughter Sana would take a remote post when construction finished.
A welcome distance | A younger relative wanted the city promotion Sana would vacate. He learned about the promise only after others had spoken on his behalf.
The journey offered | Sana agreed to leave so that the council could start its new service. Her partner asked whether Sana had also considered what the arrangement demanded of them.
Arrival | The remote town had one empty office and many unfinished petitions. Sana found good work there and still wondered who had been allowed to decide.
An undesired gift | Her relative turned down the promotion and spent a week helping with the petitions. He refused to let an old commitment explain his whole future.
Letters home | The steward wrote that acting honorably had cost more than she expected. Sana asked who had been consulted when the promise was made.
The open question | The council invited Sana back early. The town she served asked for a say before anybody promised another transfer.
What loyalty requires | Sana stayed through the winter and negotiated a funded post. A colleague volunteered after reviewing its terms.
The return | At home her relatives welcomed her without settling whether she should have left. She asked them to keep discussing it.
A pledge revised | The next district pledge named who could consent to a posting and who would bear its costs.
`,
  "vedas": `
Before the rain | At an outdoor lesson, a music teacher asked her students why their town sang together at the first heavy rain.
Flame | One student remembered a lamp being passed from hand to hand. His grandmother had called it a way to welcome a guest.
Two heights | Another watched two birds on the school roof. She heard one call and thought about the patience of the other as it listened.
Many names | A market vendor described the rain by what it did for his plants. A builder used a different word for the same water passing through a roof.
The measured verse | They tried singing an old meter while clapping. The rhythm carried the group even when nobody fully agreed on the image.
Changing weather | A storm stopped the lesson. Under shelter the youngest asked who first decided to call any of it creation.
An open end | The teacher shared a riddle whose ending held the question open. The students waited for her to add a solution.
Different accounts | A forecaster offered a useful account of how the storm formed. The musician asked what the rhythm had helped them notice while they waited.
The same rain | When the street opened again, they heard a tin roof, the gutter, and footsteps beginning to move in different times.
A question to carry | They sang together the next week. The youngest student brought another question instead of a verdict.
`,
  "upanishads": `
The inherited name | A maker named Rini was asked to present her family trade to a classroom. She found the description precise about her work and thin about everything else.
An easy answer | A student asked what she would be without her workshop. Rini started naming possessions before realizing she could lose each one and still hear the question.
The bicycle bell | Walking home, she noticed a bicycle bell, irritation, and then relief as the bike passed. Each sensation had come and gone.
The coach | An older neighbor compared training attention to learning to steer. Knowing the way to the market did not make the pull of a crowded street disappear.
The sour soup | Rini dissolved salt into a pot, then tried to find it with a spoon. She could taste it from every side of the bowl.
Another way to look | Her sister asked what entitled her to move from a kitchen example to a claim about everything. Rini could answer only that it made the claim easier to consider.
The lost object | When a treasured tool broke, Rini could observe her distress. She still needed a moment, and a friend still helped mend the handle.
Testing a claim | In the workshop, apprentices described attention differently. They compared experiences instead of demanding identical words.
Two questions | One apprentice wanted a definition of herself. Another wanted to know whether she had been living as though her title were all she had.
A wider frame | Rini returned to the classroom with the same trade description. After reading it, she invited students to ask what it had left out.
`,
  "bhagavad-gita": `
At the flood line | Flood coordinator Jaya had to close a bridge that served her own neighborhood. A truck bringing supplies was already on the far approach.
Neither choice was clean | Leaving the bridge open could harm travelers. Closing it meant the community clinic might wait much longer for supplies.
A colleague's question | An engineer asked Jaya to name the work she had accepted and what she wished other people would think of her after doing it.
What is hers to do | She could inspect the support, consult the clinic, and warn the truck. Even excellent preparation could not ensure a painless result.
The useful alternative | A volunteer found boats small enough to use an unaffected landing. The plan required extra hands and would carry less than the truck.
The decision | Jaya closed the bridge and arranged the relay. She signed both the closure notice and a report explaining what had delayed the transport.
The aftershock | When angry comments arrived, she listened for what would make the next decision better. Some anger was information and some expressed real grief.
Action and care | Jaya found that giving up control over praise did not require caring less about what happened to the clinic.
A hard audit | The delivery was short of its target. The team measured which compartments could be filled sooner if they faced a similar emergency.
At the next crossing | Jaya promised careful work again. She thought about how much the difference between resolve and indifference depended on what she did next.
`,
  "devi-mahatmya": `
The night shelter | Winter exposed gaps in one district's emergency shelter. Volunteers found each person could cover only a few of the urgent jobs.
A long vacancy | Nobody volunteered to coordinate. The last coordinator had been praised until she asked to be paid for the work.
The many gifts | Savi agreed to organize if the kitchen, maintenance, and care teams could make their own decisions. Each team gave her something useful to carry.
First arrivals | Staff opened the shelter before every arrangement was in place. When the lock broke, a displaced resident fixed it with tools he had kept dry.
The multiplying forms | The city introduced a different approval form for each meal. Whenever one list was settled, another rule produced two new queues.
An agreed boundary | Savi negotiated one intake desk. The volunteers insisted that its power to share records came with a written limit and an appeal process.
The sharp reply | A donor asked Savi to present the effort as his achievement. She chose a public meeting where every team could speak.
Words of thanks | Residents testified about safe beds and mistakes staff still needed to correct. Staff learned that gratitude and criticism could occupy the same sentence.
A place at the meeting | The following winter, two former residents joined the shelter committee. The donor funded equipment and sat in the audience.
Shared strength | Savi kept the keys on a public hook by the desk. Emergency power mattered enough that she wanted everyone to know who held it.
`,
  "kashmiri-shaivism": `
The rehearsal light | A theater technician named Anu believed her life happened out in front, where actors were seen. Her own days felt mostly like adjustment and waiting.
A lighting fault | When the control board reset, the same stage looked like three different rooms in seconds. The actors kept speaking through the shifts.
An inward switch | Anu watched her annoyance rise and realized she could also notice the movement of attention that made annoyance feel like the only thing there was.
Recognizing the work | A director asked her to describe the stage before she changed it again. She named the doorway and a bright stripe she had previously treated as a defect.
The shared field | From the sound desk the same rehearsal contained different relationships. The sound operator could place a whisper Anu had hardly heard.
One scene | They worked together to keep the whisper and the stripe visible. The scene became richer without requiring either person to give up a point of view.
A stubborn limit | Knowing this did not make Anu less tired. She asked for a break, and somebody else carried on.
The ordinary return | After water and a short walk, she returned to the same board and found herself more willing to see what had been available all along.
A disputed thought | The director wondered whether this demonstrated something about reality or only about attention. Anu found both possibilities worth taking seriously.
The view from back here | On opening night Anu watched from the booth. She no longer needed to picture herself elsewhere to recognize herself as part of what was happening.
`,
  "ashtavakra-gita": `
An expensive coat | The city gave mediator Jin a ceremonial coat. Her daughter laughed when Jin began waiving off neighbors who usually stopped to speak to her.
The judging room | At the next meeting Jin felt insulted by a criticism and noticed the heat in her face before she replied.
A second place | A colleague asked if she could stay with the feeling a while. Jin could recognize it without treating it as an order to defend herself.
Taking off the coat | She hung it on the chair. The room stopped feeling like a stage she needed to manage, though the problem on the table remained.
A sharp memory | She still remembered the criticism on the walk home. Each time it appeared she had a chance to notice what else was happening.
The blind spot | At the following meeting Jin used her calm voice to avoid an apology. Her daughter asked what good inner distance did if it helped her overlook the injury.
An act of repair | Jin acknowledged the missed complaint and reopened the case. She could do this without needing the decision to prove what kind of person she was.
A familiar task | Afterwards she returned the coat, went home, and washed last night's dishes. None of the work required her to play the city's most composed citizen.
Another summons | Months later a new coat waited for her at an awards ceremony. She wore it and remembered it could come off.
What remains present | Under the bright lights she noticed that one part of the experience seemed able to observe embarrassment and pleasure alike. She wondered what that recognition amounted to.
`,
  "yoga-sutras": `
The shifting bow | Violin student Jo could play a passage alone and lost the rhythm as soon as her teacher raised a pencil.
The returning thought | The mistake kept replaying long after the lesson. Jo noticed she had taken one small event and built a durable account of herself around it.
A repeatable exercise | Her teacher set a short practice: choose a note, return after an interruption, and put down the bow before tiredness turned the work careless.
One minute | Jo could manage a minute. The next day she pushed for ten and became so irritated she forgot to hear the changes in pitch.
Making room | She returned to the shorter practice. On a noisy afternoon she considered the interruption as something she could respond to deliberately.
The next chair | She found herself jealous of another player's progress and asked him how he had practiced. He explained a fingering he had learned from her.
Restraint and attention | Rehearsal went better once the students stopped interrupting and started listening between their own parts. The shared rules gave attention somewhere to settle.
Failure during performance | At the concert Jo missed the same entry. She returned on the next beat and stayed with the ensemble until the end.
Things that remain | She still wanted to improve. She also discovered it was possible to want improvement and stop listening for applause while the piece was under way.
The next practice | On Monday she began with one note again. The pattern seemed small enough to carry into parts of life where no one kept time for her.
`,
};

export function getBookStory(bookId: string): StoryPage[] | undefined {
  if (!Object.hasOwn(stories, bookId)) return undefined;
  return stories[bookId].trim().split("\n").map(line => {
    const separator = line.indexOf(" | ");
    return { title: line.slice(0, separator), text: line.slice(separator + 3) };
  });
}

// Public-domain Shakespeare excerpts, one per speaker format, for trying Cue out and for parser tests.

export const SAMPLE_COLON = `A Midsummer Night's Dream (excerpts)

ACT I
SCENE II. Athens. Quince's house.
[Enter QUINCE, SNUG, BOTTOM, FLUTE, SNOUT, and STARVELING]

QUINCE: Is all our company here?
BOTTOM: You were best to call them generally, man by man, according to the scrip.
QUINCE: Here is the scroll of every man's name, which is thought fit, through all Athens, to play in our interlude before the Duke and the Duchess, on his wedding-day at night.
BOTTOM: First, good Peter Quince, say what the play treats on, then read the names of the actors, and so grow to a point.
QUINCE: Marry, our play is, The most lamentable comedy, and most cruel death of Pyramus and Thisby.
BOTTOM: A very good piece of work, I assure you, and a merry. Now, good Peter Quince, call forth your actors by the scroll. Masters, spread yourselves.
QUINCE: Answer as I call you. Nick Bottom, the weaver.
Bottom: Ready. Name what part I am for, and proceed.
QUINCE: You, Nick Bottom, are set down for Pyramus.
BOTTOM: What is Pyramus? A lover, or a tyrant?
QUINCE: A lover, that kills himself most gallant for love.
BOTTOM: That will ask some tears in the true performing of it. If I do it, let the audience look to their eyes. I will move storms; I will condole in some measure. (To the others) Yet my chief humour is for a tyrant.
QUINCE: Francis Flute, the bellows-mender.
FLUTE: Here, Peter Quince.
QUINCE: Flute, you must take Thisby on you.
FLUTE: What is Thisby? A wandering knight?
QUINCE: It is the lady that Pyramus must love.
FLUTE: Nay, faith, let not me play a woman. I have a beard coming.
QUINCE: That's all one. You shall play it in a mask, and you may speak as small as you will.
BOTTOM: An I may hide my face, let me play Thisby too. I'll speak in a monstrous little voice: 'Thisne, Thisne!'
QUINCE: No, no; you must play Pyramus: and, Flute, you Thisby.
BOTTOM: Well, proceed.

ACT III
SCENE I. A wood near Athens.
[Enter QUINCE, SNUG, BOTTOM, FLUTE, SNOUT, and STARVELING]

BOTTOM: Are we all met?
QUINCE: Pat, pat; and here's a marvellous convenient place for our rehearsal. This green plot shall be our stage, this hawthorn-brake our tiring-house; and we will do it in action as we will do it before the Duke.
BOTTOM: Peter Quince!
QUINCE: What sayest thou, bully Bottom?
BOTTOM: There are things in this comedy of Pyramus and Thisby that will never please. First, Pyramus must draw a sword to kill himself; which the ladies cannot abide. How answer you that?
SNOUT: By'r lakin, a parlous fear.
STARVELING: I believe we must leave the killing out, when all is done.
BOTTOM: Not a whit: I have a device to make all well. Write me a prologue; and let the prologue seem to say, we will do no harm with our swords, and that Pyramus is not killed indeed.
`

export const SAMPLE_PERIOD = `Romeo and Juliet (excerpt)

ACT II
SCENE II. Capulet's orchard.
Enter Romeo.

ROMEO. He jests at scars that never felt a wound.
[Juliet appears above at a window.]
But soft, what light through yonder window breaks?
It is the east, and Juliet is the sun.
Arise, fair sun, and kill the envious moon,
Who is already sick and pale with grief,
That thou her maid art far more fair than she.
JULIET. Ay me.
ROMEO. She speaks.
O speak again, bright angel, for thou art
As glorious to this night, being o'er my head,
As is a winged messenger of heaven.
JULIET. O Romeo, Romeo, wherefore art thou Romeo?
Deny thy father and refuse thy name.
Or if thou wilt not, be but sworn my love,
And I'll no longer be a Capulet.
ROMEO. [Aside.] Shall I hear more, or shall I speak at this?
JULIET. 'Tis but thy name that is my enemy;
Thou art thyself, though not a Montague.
What's Montague? It is nor hand nor foot,
Nor arm nor face, nor any other part
Belonging to a man. O be some other name.
What's in a name? That which we call a rose
By any other name would smell as sweet.
ROMEO. I take thee at thy word.
Call me but love, and I'll be new baptis'd;
Henceforth I never will be Romeo.
JULIET. What man art thou that, thus bescreen'd in night,
So stumblest on my counsel?
ROMEO. By a name
I know not how to tell thee who I am:
My name, dear saint, is hateful to myself,
Because it is an enemy to thee.
NURSE. [Within.] Madam!
JULIET. I hear some noise within. Dear love, adieu.
Anon, good Nurse!
[Exit.]
`

export const SAMPLE_OWNLINE = `Macbeth (excerpt)

ACT 1, SCENE 7
Macbeth's castle.

MACBETH
How now! what news?

LADY MACBETH
He has almost supp'd: why have you left the chamber?

MACBETH
Hath he ask'd for me?

LADY MACBETH
Know you not he has?

MACBETH
We will proceed no further in this business:
He hath honour'd me of late; and I have bought
Golden opinions from all sorts of people,
Which would be worn now in their newest gloss,
Not cast aside so soon.

LADY MACBETH
Was the hope drunk
Wherein you dress'd yourself? hath it slept since?
And wakes it now, to look so green and pale
At what it did so freely? From this time
Such I account thy love.

MACBETH
Prithee, peace:
I dare do all that may become a man;
Who dares do more is none.

LADY MACBETH
(scornfully)
What beast was't, then,
That made you break this enterprise to me?
When you durst do it, then you were a man.

MACBETH
If we should fail?

LADY MACBETH
We fail!
But screw your courage to the sticking-place,
And we'll not fail.

(They exit.)
`

export const SAMPLES = [
  { title: "A Midsummer Night's Dream", format: 'NAME: line', text: SAMPLE_COLON },
  { title: 'Romeo and Juliet', format: 'NAME. line', text: SAMPLE_PERIOD },
  { title: 'Macbeth', format: 'NAME on its own line', text: SAMPLE_OWNLINE },
]

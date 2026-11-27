# Hashing and chain of custody in Doe v. Bonnell: a review of Jesus Peña's opinions

*Doe v. Bonnell, No. 1:25-cv-20757 (S.D. Fla.). Based on public filings on [CourtListener](https://www.courtlistener.com/docket/69650487/doe-v-bonnell/) and the court reporter's transcript of the October 2, 2026 hearing. Current as of November 27, 2026. This is not legal advice. Every quote links to its source, so check it before repeating anything here.*

Jesus F. Peña (e-Forensics Inc.) is the plaintiff's digital forensics expert. Across five declarations and an expert report he makes the same argument repeatedly. Because Bonnell did not generate cryptographic hash values when he exported his Discord chats, Peña says, the production "cannot be authenticated" and is "entirely unreliable." The plaintiff's sanctions briefing relies on that argument, and Peña testified at the evidentiary hearing on the sanctions motion on October 2, 2026 ([ECF 309](https://www.courtlistener.com/docket/69650487/doe-v-bonnell/)). The court has not ruled yet. Section 5 goes through what the hearing transcript says.

This document first explains what a hash is and does, using primary sources. It then explains why Discord makes the whole question awkward. After that it goes through Peña's statements one at a time, then covers the parts of his position that hold up. It ends with what Peña and Bonnell said about all this under oath on October 2.

## Contents

1. [Technical background](#1-technical-background)
    - [1.1 What a hash is](#11-what-a-hash-is)
    - [1.2 What a hash proves, and what it doesn't](#12-what-a-hash-proves-and-what-it-doesnt)
    - [1.3 A hash is not a digital signature](#13-a-hash-is-not-a-digital-signature)
    - [1.4 How electronic evidence is actually authenticated](#14-how-electronic-evidence-is-actually-authenticated)
    - [1.5 Chain of custody](#15-chain-of-custody)
2. [The Discord problem](#2-the-discord-problem)
    - [2.1 Discord has no export that gives both sides of a conversation with a hash](#21-discord-has-no-export-that-gives-both-sides-of-a-conversation-with-a-hash)
    - [2.2 Discord does not store or confirm any hash, and can't be made to hand over the content](#22-discord-does-not-store-or-confirm-any-hash-and-cant-be-made-to-hand-over-the-content)
    - [2.3 A hash of an archive only helps someone who has the whole archive](#23-a-hash-of-an-archive-only-helps-someone-who-has-the-whole-archive)
3. [Peña's claims, evaluated](#3-peñas-claims-evaluated)
    - [3.1 "A hash would produce a value corresponding to today's date"](#31-a-hash-would-produce-a-value-corresponding-to-todays-date)
    - [3.2 "Hash at collection is the only way to authenticate; without it the production is entirely unreliable"](#32-hash-at-collection-is-the-only-way-to-authenticate-without-it-the-production-is-entirely-unreliable)
    - [3.3 He applies the opposite standard to the plaintiff's evidence](#33-he-applies-the-opposite-standard-to-the-plaintiffs-evidence)
    - [3.4 He mislabels his own hash](#34-he-mislabels-his-own-hash)
    - [3.5 "Tampering" claims that look like transcription or OCR errors](#35-tampering-claims-that-look-like-transcription-or-ocr-errors)
    - [3.6 Smaller points](#36-smaller-points)
4. [Where Peña has a point, and why it matters less than it sounds](#4-where-peña-has-a-point-and-why-it-matters-less-than-it-sounds)
5. [The October 2 hearing](#5-the-october-2-hearing)
    - [5.1 What the source is](#51-what-the-source-is)
    - [5.2 Peña's testimony](#52-peñas-testimony)
    - [5.3 Bonnell's testimony on collection](#53-bonnells-testimony-on-collection)
    - [5.4 What the judge said](#54-what-the-judge-said)
    - [5.5 What the hearing adds](#55-what-the-hearing-adds)
6. [Sources](#6-sources)

---

## 1. Technical background

### 1.1 What a hash is

A cryptographic hash function takes any input and produces a short, fixed-length value. NIST defines a hash value simply as "the result of applying a hash function to data" ([NIST SP 800-102, via the CSRC glossary](https://csrc.nist.gov/glossary/term/hash_value)).

The Advisory Committee Note to Federal Rule of Evidence 902(14), the rule that lets parties authenticate copied data by hash, gives the courtroom version ([FRE 902, 2017 Committee Note](https://www.law.cornell.edu/rules/fre/rule_902)):

> "A hash value is a number that is often represented as a sequence of characters and is produced by an algorithm based upon the digital contents of a drive, medium, or file. If the hash values for the original and copy are different, then the copy is not identical to the original. If the hash values for the original and copy are the same, it is highly improbable that the original and copy are not identical."

The value depends only on the bytes. It does not depend on when you compute it, who computes it, or what the file is called. Here are the hashes of the five-byte input `hello`:

```
MD5      5d41402abc4b2a76b9719d911017c592                                  (32 hex characters, 128 bits)
SHA-256  2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824  (64 hex characters, 256 bits)
```

Run those algorithms on `hello` today, in 2022 or in 2040 and you get the same strings. Change one byte and the value changes completely. The lengths will matter in section 3.4. An MD5 value always has 32 hex characters and a SHA-256 value always has 64.

### 1.2 What a hash proves, and what it doesn't

A hash answers one question: is this copy bit-for-bit identical to the thing that was hashed earlier? NIST's forensic guide describes it in exactly those terms ([NIST SP 800-86, p. 4-8](https://nvlpubs.nist.gov/nistpubs/Legacy/SP/nistspecialpublication800-86.pdf#page=40)):

> "After a backup or imaging is performed, it is important to verify that the copied data is an exact duplicate of the original data. Computing the message digest of the copied data can be used to verify and ensure data integrity."

It answers nothing beyond that. A hash computed at collection proves that the data has not changed since it was hashed. It does not prove that the data was genuine before it was hashed. Anyone can hash a fabricated file, and the hash will faithfully protect the fabrication from then on. The 902(14) Committee Note says the same thing about what a hash-based certification leaves open:

> "For example, in a criminal case in which data copied from a hard drive is proffered, the defendant can still challenge hearsay found in the hard drive, and can still challenge whether the information on the hard drive was placed there by the defendant."

Integrity means the data is unchanged since some point. Authenticity means the data is what it claims to be. A hash establishes the first, from the moment it was computed. It cannot establish the second.

### 1.3 A hash is not a digital signature

A digital signature uses a private key. It ties data to a particular signer, and the signature has a hash inside it. NIST defines it as follows ([FIPS 186-5, via the CSRC glossary](https://csrc.nist.gov/glossary/term/digital_signature)):

> "The result of a cryptographic transformation of data that, when properly implemented, provides a mechanism for verifying origin authentication, data integrity, and signatory non-repudiation."

A plain hash provides none of the origin or non-repudiation parts. If Discord signed exports with its own key, a recipient could verify that a chat log came from Discord unaltered. Discord does not do that (section 2).

### 1.4 How electronic evidence is actually authenticated

Federal Rule of Evidence 901(a) sets a low, flexible bar ([FRE 901](https://www.law.cornell.edu/rules/fre/rule_901)):

> "To satisfy the requirement of authenticating or identifying an item of evidence, the proponent must produce evidence sufficient to support a finding that the item is what the proponent claims it is."

Rule 901(b) lists examples, none of which is a hash:

- (b)(1) "Testimony that an item is what it is claimed to be." For a chat, that usually means a participant in the conversation.
- (b)(3) "A comparison with an authenticated specimen by an expert witness or the trier of fact." That includes comparing one party's copy of a conversation with the other party's.
- (b)(4) "The appearance, contents, substance, internal patterns, or other distinctive characteristics of the item, taken together with all the circumstances."

Rule 902(14) adds hash comparison as a way to self-authenticate a copy without calling a witness. The Committee Note says it is not exclusive:

> "Nothing in the amendment is intended to limit a party from establishing authenticity of electronic evidence on any ground provided in these Rules, including through judicial notice where appropriate."

### 1.5 Chain of custody

NIST describes forensics as preserving "the integrity of the information and maintaining a strict chain of custody for the data" ([SP 800-86, p. 2-1](https://nvlpubs.nist.gov/nistpubs/Legacy/SP/nistspecialpublication800-86.pdf#page=15)). Chain of custody is the documented history of who held the evidence and when. Hashes help document it from the point of acquisition forward. SWGDE's guidance for examiners who acquire online content says ([SWGDE, Best Practices for Acquiring Online Content, v1.1, §7.3](https://www.swgde.org/21-f-001-2)):

> "NIST-approved secure hash algorithms should be used to calculate digests to validate and uniquely identify the entire collection data set, as well as the individual content (files) acquired..."

These are best practices for forensic examiners acquiring evidence. They are not rules of civil procedure for a party producing its own chat history. The Federal Rules of Civil Procedure say nothing about hashing. On the form of production, Rule 34(b)(2)(E)(ii) requires ESI "in a form or forms in which it is ordinarily maintained or in a reasonably usable form or forms" ([FRCP 34](https://www.law.cornell.edu/rules/frcp/rule_34)).

---

## 2. The Discord problem

Peña's standard assumes a hash means something to the other side. For Discord direct messages, it can mean very little, for three reasons.

### 2.1 Discord has no export that gives both sides of a conversation with a hash

Discord's official export is the Data Package. Discord's own support article describes what it contains ([Discord, "Your Discord Data Package"](https://support.discord.com/hc/en-us/articles/360004957991-Your-Discord-Data-Package)):

> "The messages folder contains all the messages that you have sent on Discord."

It covers one side of each conversation. Attachments appear as "A CDN link to any images, or files you included in your message," not as the files themselves. The article says nothing about hashes, checksums or signatures. Peña acknowledges this himself (ECF 263-5 ¶7): "the messages are strictly for the account holder."

To get both sides of a DM, people use third-party tools such as [DiscordChatExporter](https://github.com/Tyrrrz/DiscordChatExporter), which is what Bonnell used. It logs in with the user's account and saves what that account can see as HTML, TXT, CSV or JSON. It generates no hashes. Its README also warns that "automating user accounts is against Discord TOS and may result in you getting banned." Bot tokens are the ToS-compliant alternative, but a bot cannot read a user's private DMs. Peña makes the same point in ECF 263-5 ¶7: "neither tool generates native cryptographic hashes." Bonnell gave the same reason at the October 2 hearing. Asked why he didn't use Discord's Data Package, he said it "won't show you the other side of the conversation, only the client or user requesting a particular backup" (section 5.3).

### 2.2 Discord does not store or confirm any hash, and can't be made to hand over the content

A hash means more when an independent party holds it. If Discord published or signed a hash of each conversation, the other side could check a production against it. Discord does neither. Any hash Bonnell computed over his own export would be his own statement about his own file. It would prove the file didn't change after he hashed it. It could not show that the file matched what was on Discord's servers.

The independent source, Discord itself, generally cannot be subpoenaed for message content in a civil case. The Stored Communications Act provides that a provider "shall not knowingly divulge to any person or entity the contents of a communication while in electronic storage by that service" ([18 U.S.C. § 2702(a)(1)](https://www.law.cornell.edu/uscode/text/18/2702)), subject to exceptions such as user consent (§ 2702(b)(3)). Courts have quashed civil subpoenas for private social-media messages on that basis ([Crispin v. Christian Audigier, Inc., 717 F. Supp. 2d 965 (C.D. Cal. 2010)](https://jolt.law.harvard.edu/digest/crispin-v-christian-audigier-inc)).

### 2.3 A hash of an archive only helps someone who has the whole archive

Suppose Bonnell had exported his whole Discord history and hashed it. To check that hash, you need the identical file. In civil discovery the other side doesn't get the whole file. Rule 26(b)(1) limits discovery to "nonprivileged matter that is relevant to any party's claim or defense and proportional to the needs of the case" ([FRCP 26](https://www.law.cornell.edu/rules/frcp/rule_26)). Bonnell produced selected, redacted conversations. Any subset or redaction is a different file with a different hash. The plaintiff could never verify the archive-level hash. Only Bonnell or a neutral examiner with the full archive could.

Per-item hashing narrows the problem. E-discovery load files commonly carry a hash field for each document. But each per-item hash still comes from the producing party's own export, so it shows the production matches what that party collected. It doesn't show that the collection matched Discord.

The check that does work for chats is comparing against the other participant's copy, as in Rule 901(b)(3). In this case that comparison was done, and it worked (see 3.2).

---

## 3. Peña's claims, evaluated

The claims are ordered from strongest critique to weakest.

### 3.1 "A hash would produce a value corresponding to today's date"

[ECF 147-1 ¶5, p. 6](https://storage.courtlistener.com/recap/gov.uscourts.flsd.684111/gov.uscourts.flsd.684111.147.1.pdf#page=6) (amended declaration, Oct 8, 2025):

> "working with the exported 'preserved' data that was not digitally fingerprinted at the outset, can not be authenticated and validated because running a cryptographic hash algorithm would produce a value corresponding to today's date NOT the date at which the data was collected. Therefore, there is no way of determining if the data was altered AFTER the preservation."

**Evaluation.** This statement is technically wrong. A hash value does not correspond to a date. An unaltered file gives the same hash whenever it is computed (section 1.1). A defensible version of the point would be that no hash was recorded in 2025, so there is no stored value to compare against today. That is a narrower claim. It is also true of most evidence in most civil cases, which is why Rules 901(b)(1), (b)(3) and (b)(4) exist. When he testified on October 2, Peña described hash checking correctly and made the narrower point instead (section 5.2).

### 3.2 "Hash at collection is the only way to authenticate; without it the production is entirely unreliable"

This is his main thesis, repeated almost word for word in [ECF 139-1 ¶16, p. 8](https://storage.courtlistener.com/recap/gov.uscourts.flsd.684111/gov.uscourts.flsd.684111.139.1.pdf#page=8), [ECF 249-2, Conclusion 10, pp. 22-23](https://storage.courtlistener.com/recap/gov.uscourts.flsd.684111/gov.uscourts.flsd.684111.249.2.pdf#page=22), and [ECF 285-1 ¶2, pp. 2-3](https://storage.courtlistener.com/recap/gov.uscourts.flsd.684111/gov.uscourts.flsd.684111.285.1.pdf#page=2):

> "the foundational principle of digital forensics dictates that cryptographic hash values must be generated at the time of collection to ensure the integrity and authenticity of the data. Without these unique digital identifiers, there is no reliable method to determine if the data set has been altered or compromised at any point after its initial collection. This principle is the cornerstone of digital forensics practice. ... The Defendant's mismanagement renders the production entirely unreliable as it cannot be authenticated if asked to reproduce findings from it."

Plaintiff's counsel built on it in the sanctions reply ([ECF 275, p. 10](https://storage.courtlistener.com/recap/gov.uscourts.flsd.684111/gov.uscourts.flsd.684111.275.0.pdf#page=10)): "per Peña, a contemporaneous hash is the only way to confirm ESI was not altered after collection — the cornerstone of authentication" and "FRE 902(13) and (14) explicitly rely on cryptographic hashes to self-authenticate electronic records."

**Evaluation.** The thesis has three problems.

1. A hash proves integrity, not authenticity (section 1.2). Hashing at collection would not have established that Bonnell's export was genuine. It would only have frozen the export as it was when hashed.
2. "No reliable method" is contradicted by the Federal Rules of Evidence and by the Committee Note to the very rule counsel cites. Rule 902(14) is one route and "Nothing in the amendment is intended to limit a party from establishing authenticity of electronic evidence on any ground provided in these Rules" (section 1.4).
3. Peña's own work in this case disproves it. In his first declaration he compared Bonnell's export of the Rose conversation (S.B.001690) with a screenshot of the same conversation from Rose's side (S.B.001617) and found an apparent inconsistency ([ECF 139-1 ¶¶17-18, pp. 8-11](https://storage.courtlistener.com/recap/gov.uscourts.flsd.684111/gov.uscourts.flsd.684111.139.1.pdf#page=8)). Five days later he withdrew it. The "inconsistency" was Discord's timestamp grouping, which hides the time on consecutive messages ([ECF 147-1 ¶3, p. 3](https://storage.courtlistener.com/recap/gov.uscourts.flsd.684111/gov.uscourts.flsd.684111.147.1.pdf#page=3)). That is a comparison against an independent copy under Rule 901(b)(3), and it ended up corroborating Bonnell's export. No hash was involved.

As for "if asked to reproduce findings," any examiner can re-export a conversation that still exists and compare it with the production. A hash adds nothing to that comparison.

Peña repeated the thesis under oath on October 2: a hash is "the only tool that we have to authenticate and validate," and being able to check one matters most "because everything comes from -- has to come from a trusted source" (section 5.2).

### 3.3 He applies the opposite standard to the plaintiff's evidence

In his supplemental declaration, Peña relies on a screenshot of a Discord exchange between Bonnell and "Witness C," which plaintiff's counsel gave him ([ECF 285-1 ¶¶7-8, 10, pp. 3-5](https://storage.courtlistener.com/recap/gov.uscourts.flsd.684111/gov.uscourts.flsd.684111.285.1.pdf#page=3)):

> "On August 14, 2026, Plaintiff's counsel provided me with a screenshot depicting a Discord message exchange... I preserved the screenshot using AccessData FTK Imager."
>
> "Independent evidence — the screenshot — establishes that this exchange occurred on November 29, 2024 and that Defendant was a party to it."

**Evaluation.** The screenshot was not hashed when it was captured. Peña hashed his copy after counsel sent it to him, more than 20 months after the conversation. By his own rule ("hash values must be generated at the time of collection"), that screenshot "cannot be authenticated." Instead he calls it evidence that "establishes" the exchange. Hashing it on receipt only proves that his copy hasn't changed since August 14, 2026.

Bonnell's counsel raised exactly this inconsistency ([ECF 289, p. 2](https://storage.courtlistener.com/recap/gov.uscourts.flsd.684111/gov.uscourts.flsd.684111.289.0_1.pdf#page=2)). Plaintiff's answer is telling. The court struck that response under [ECF 301](https://www.courtlistener.com/docket/69650487/doe-v-bonnell/) for being filed without leave, but it shows how the plaintiff itself would authenticate the screenshot ([ECF 298, p. 13](https://storage.courtlistener.com/recap/gov.uscourts.flsd.684111/gov.uscourts.flsd.684111.298.0_1.pdf#page=13)):

> "Witness C authenticates the conversation depicted in the screenshot... while Peña documents and preserves the integrity of the digital artifact he received."

That is the correct analysis. A participant testifies to authenticity under Rule 901(b)(1), and the hash covers integrity after receipt. It is also exactly the analysis Peña refuses to apply to Bonnell, who was a participant in every conversation he produced.

### 3.4 He mislabels his own hash

[ECF 285-1 ¶8, p. 4](https://storage.courtlistener.com/recap/gov.uscourts.flsd.684111/gov.uscourts.flsd.684111.285.1.pdf#page=4):

> "The digital fingerprint (MD5 hash value) of the resulting image is: 63c1bd87e4f52c44a1dd2afd9bd0acfbc9694bdf87c45817393da0c5970a03e9."

**Evaluation.** The quoted value has 64 hexadecimal characters (256 bits), so it cannot be an MD5 hash. An MD5 hash is always 32 hexadecimal characters (128 bits, section 1.1). The length is consistent with SHA-256, but length alone doesn't prove which algorithm he used, because other 256-bit hash functions also produce 64 characters. The two values he gives in ¶3 of the same declaration have 32 characters each, which is the right length for MD5. Anyone trying to reproduce this fingerprint with MD5 would get a 32-character value, never the 64-character one in the declaration. The error is small, but it sits in a sworn declaration about hash discipline, from an expert whose central opinion is that hashes are the cornerstone of digital forensics.

### 3.5 "Tampering" claims that look like transcription or OCR errors

[ECF 139-1 ¶20, pp. 12-13](https://storage.courtlistener.com/recap/gov.uscourts.flsd.684111/gov.uscourts.flsd.684111.139.1.pdf#page=12):

> "There is more evidence of tampering: the two Google Drive links that Bonnell purportedly sent to both Abby (ECF 132-6) and Peach (ECF 132-7) in the two chat threads are actually not the same links. ... The highlighted URL has ...zhr3l... (lowercase l) and the bottom one has ...zhr31.. (number 1). Also, the highlighted URL ends in Wbt/view? and the bottom one ends in WbVview?."

The amendment (147-1) withdrew only ¶¶17-18. This claim stayed, and it was repeated in the expert report as a "misrepresentation of material evidence which gave appearance of spoliation" ([ECF 249-2, Conclusion 11, pp. 24-26](https://storage.courtlistener.com/recap/gov.uscourts.flsd.684111/gov.uscourts.flsd.684111.249.2.pdf#page=24)).

**What the exhibits show.** I rendered both exhibit pages. The differences are real, and they follow a recognizable pattern.

| | [ECF 132-7](https://storage.courtlistener.com/recap/gov.uscourts.flsd.684111/gov.uscourts.flsd.684111.132.7.pdf#page=2) (Peach chat log) | [ECF 132-6](https://storage.courtlistener.com/recap/gov.uscourts.flsd.684111/gov.uscourts.flsd.684111.132.6.pdf#page=2) (Bonnell's compiled media log) |
|---|---|---|
| Scheme | `https://` | `https ://` |
| Domain | `drive.google.com` | `drive.qoogle.com` |
| URL 1 ID | `...Vzhr3l-8sfs...` | `...Vzhr31-8sfs...` |
| URL 1 end | `...ChCWbt/view` | `...ChCWbVview` |
| URL 2 ID | `1kGX8Wzju_I8-n1BN...` | `1 kGX8Wzju_18n 1BN...` |

Every difference is a standard OCR confusion: `l` and `I` read as `1`, `t/` merged into `V`, `g` read as `q`, and spaces inserted or hyphens dropped. Nobody tampering with evidence changes `google` to `qoogle`. Peña did not mention the `qoogle` line, and it is the clearest sign of what happened. Bonnell's description of how he built Exhibit E fits this. As quoted by the plaintiff, he said he sorted the Abbymc thread, removed messages without media and logged the rest, "merg[ing]" files "to make it line up" ([ECF 275, pp. 2, 5](https://storage.courtlistener.com/recap/gov.uscourts.flsd.684111/gov.uscourts.flsd.684111.275.0.pdf#page=2), citing Bonnell Dep. 305-07). Exhibit E is a summary he compiled by hand, not a native record. Its Drive links look like they were transcribed from an image or a PDF text layer. At the October 2 hearing Bonnell testified that he made Exhibit E by hand and "might have asked ChatGPT to take both files and merge them together" (section 5.3). He didn't say which files, so this doesn't settle where the character errors came from. The OCR pattern in the table above still fits them best.

That makes Exhibit E a sloppy summary, and the plaintiff has separate, stronger complaints about whether it is complete (section 4). But calling character-level transcription noise "tampering" repeats the mistake Peña retracted in 147-1: treating an artifact of how a copy was made as evidence that someone changed the original.

### 3.6 Smaller points

- **Calling a Drive ID "cryptographic."** In [ECF 263-5 ¶6, p. 4](https://storage.courtlistener.com/recap/gov.uscourts.flsd.684111/gov.uscourts.flsd.684111.263.5.pdf#page=4) he refers to "the file's unique cryptographic Item ID." A Google Drive file ID is an opaque identifier, not a hash of the file. In ¶7 he says that after export "digital authentication must be performed manually," which again treats hashing as if it were authentication.
- **"A digital signature that uniquely identifies data."** Footnote 4 of the report ([ECF 249-2, pp. 7-8](https://storage.courtlistener.com/recap/gov.uscourts.flsd.684111/gov.uscourts.flsd.684111.249.2.pdf#page=7)) defines a hash as "a digital signature." To be fair to him, that wording appears in a NIST document, the glossary of [NISTIR 8011 Vol. 3](https://nvlpubs.nist.gov/nistpubs/ir/2018/NIST.IR.8011-3.pdf#page=201) (under "Message Digest," attributed to SP 800-92). It is loose wording. The same glossary defines "Digital Signature" separately as a private-key operation, and NIST's primary forensic guide says "a message digest is a hash that uniquely identifies data" (SP 800-86, p. 4-8). It's a minor point, but the report relies on the conflation that a hash says who produced the data.
- **Inferring unsound preservation from silence.** [ECF 249-2, Conclusion 10, p. 23](https://storage.courtlistener.com/recap/gov.uscourts.flsd.684111/gov.uscourts.flsd.684111.249.2.pdf#page=23) reads: "there is no evidence in any of the materials produced or in pleadings by Defendant that indicate ESI was preserved in a forensically sound manner." He examined no device. The heading of the conclusion itself hedges with "appears to." Bonnell refused a forensic examination, so this gap is partly his doing. Even so, the conclusion rests on what isn't in the pleadings, not on an examination. On cross-examination at the hearing Peña agreed that without imaging a device he can't say whether anything was destroyed (section 5.2), and the judge declined to order a neutral examination (section 5.4).

---

## 4. Where Peña has a point, and why it matters less than it sounds

Some of his criticism is accurate. It is worth stating plainly, along with what it does and doesn't mean for this case.

**The HTML-to-PDF conversion lost metadata.** That is true. Bonnell's counsel confirmed the produced chats "are PDFs created from the HTML exports that Mr. Bonnell sent us for production" ([Brettler letter, ECF 147-1 Ex. 1, p. 8](https://storage.courtlistener.com/recap/gov.uscourts.flsd.684111/gov.uscourts.flsd.684111.147.1.pdf#page=8)). Converting to PDF hid the per-message timestamps that Discord groups together. The 2006 Committee Note to Rule 34 warns that a party may not "convert electronically stored information from the form in which it is ordinarily maintained to a different form that makes it more difficult or burdensome for the requesting party to use the information efficiently in the litigation." That cuts in the plaintiff's favor.

The context matters, though. The fix for lost timestamps is to produce the HTML or JSON export, not to have hashed it. The loss caused one concrete problem in the case, Peña's own mistaken tampering accusation, and he resolved it by looking at how Discord displays grouped messages. Bonnell's position is that he produced the documents "in the format he maintained them" and that the plaintiff "never moved to compel production in any other format" ([ECF 271, p. 8 n.5](https://storage.courtlistener.com/recap/gov.uscourts.flsd.684111/gov.uscourts.flsd.684111.271.0_3.pdf#page=8)).

**Hashing at acquisition is good practice for examiners.** NIST SP 800-86 and SWGDE recommend it, and Peña is right that a professional collection would have included hashes. But those documents tell examiners how to acquire evidence. They do not create a rule that a party's self-collected chat logs are inadmissible or "entirely unreliable" without hashes. As section 2 explains, for Discord DMs a hash computed by the party proves little to the other side anyway.

**The preservation letter asked for metadata.** The plaintiff's January 22, 2025 preservation demand ([ECF 263-2](https://storage.courtlistener.com/recap/gov.uscourts.flsd.684111/gov.uscourts.flsd.684111.263.2.pdf#page=2)) asked Bonnell to preserve "Associated metadata for any images/videos, including timestamps" and to use "proper techniques and protocols to preserve ESI." The plaintiff argues that a represented party who received that letter and then chose a method with no hashes and stripped metadata did so on purpose ([ECF 275, p. 6](https://storage.courtlistener.com/recap/gov.uscourts.flsd.684111/gov.uscourts.flsd.684111.275.0.pdf#page=6)). The letter does not mention hashing.

**The plaintiff's stronger arguments don't depend on hashing at all.** The core of the sanctions motion (ECF 262, 275) is about missing material, not unhashed material. According to the deposition testimony quoted in [ECF 275, p. 2](https://storage.courtlistener.com/recap/gov.uscourts.flsd.684111/gov.uscourts.flsd.684111.275.0.pdf#page=2), Bonnell said he deleted Discord messages "sometime maybe at the end of 2024" and that the Google Drive files he sent Abbymc "are not existing anymore." The plaintiff also argues that Exhibit E leaves out Drive links that appear in the produced thread, even though Bonnell swore it was a "true and correct log of every media file and Google Drive link that I ever sent to Abbymc" ([ECF 132-1 ¶8, p. 2](https://storage.courtlistener.com/recap/gov.uscourts.flsd.684111/gov.uscourts.flsd.684111.132.1.pdf#page=2)). Bonnell responds that the links "were not missing" because they appear in the thread (as characterized in ECF 275, p. 4). Those are disputes about deletion and completeness, and the court will decide them on that record. A hash would not have preserved a file that was deleted, and it would not have added a link that was left out of a summary. Peña's hashing theory gives those arguments a technical gloss, but they stand or fall on their own facts.

The hearing moved this dispute further from hashing. Bonnell testified that the Drive links are dead but he still has the files behind them, and that he withheld them as explicit and irrelevant because they show him with other people, not the plaintiff (section 5.3). That differs from the deposition testimony quoted above. If it's true, the question is whether he had to produce files he still holds. That is a discovery question, and the judge treated it as one (section 5.4).

**What the court has done so far.** The magistrate judge allowed Peña's amendment so he could "correct alleged errors in the record" ([ECF 165](https://www.courtlistener.com/docket/69650487/doe-v-bonnell/), Nov. 5, 2025). Bonnell's side has argued that Peña's reliability opinions are speculation that "identifies no actual alteration, loss, or destruction of data" ([ECF 178, p. 4](https://storage.courtlistener.com/recap/gov.uscourts.flsd.684111/gov.uscourts.flsd.684111.178.0.pdf#page=4)). The plaintiff responds that Bonnell never filed a Daubert motion, so the opinions stand unrebutted (ECF 275, p. 9). Summary judgment and the motion to dismiss are stayed until the sanctions motion is decided ([ECF 304](https://www.courtlistener.com/docket/69650487/doe-v-bonnell/)). Section 5.4 covers what the district judge said at the October 2 hearing.

---

## 5. The October 2 hearing

Judge Becerra held an evidentiary hearing on the sanctions motion on October 2, 2026. Bonnell and Peña both testified, and the minute entry says "Order to follow" ([ECF 309](https://www.courtlistener.com/docket/69650487/doe-v-bonnell/)). As of November 27 no order is on the docket. At the end of the hearing the judge said she was in a long trial "at least through Thanksgiving" ([Tr. 99:17–20](https://strawwaffle.dev/doe-v-bonnell/#p99l17-p99l20)).

### 5.1 What the source is

This section quotes the court reporter's transcript of the hearing (Mary Ann Casale, Official Court Reporter, certified November 18, 2026). The version filed with the court on November 19 is [ECF 313](https://www.courtlistener.com/docket/69650487/doe-v-bonnell/), restricted until February 17, 2027. Citations are "Tr. page:line" in the reporter's numbering, and each one links to those lines of the transcript.

### 5.2 Peña's testimony

**Background.** Peña said he has worked in digital forensics for about 26 years, mostly on trade-secret cases where he images an employee's computer ([Tr. 58:21–59:8](https://strawwaffle.dev/doe-v-bonnell/#p58l21-p59l8)). He bills about $275 an hour and had billed $25,000–30,000 on this case ([Tr. 61:9–12](https://strawwaffle.dev/doe-v-bonnell/#p61l9-p61l12)). The defense did not object to his qualifications, only to his lack of "personal knowledge about this instance" ([Tr. 59:22–60:6](https://strawwaffle.dev/doe-v-bonnell/#p59l22-p60l6)). The judge said for the record that she knows him: a client of hers hired him as an expert when she was in practice ([Tr. 59:18–60:3](https://strawwaffle.dev/doe-v-bonnell/#p59l18-p60l3)). She reserved the personal-knowledge objection: "Well, we'll get to whether or not he can testify as to this issue" ([Tr. 60:7–8](https://strawwaffle.dev/doe-v-bonnell/#p60l7-p60l8)).

**Discord.** He said Discord is not one of the platforms he usually sees ("we look at typically SMS, WhatsApp, Signal ... we don't see it a lot"), but that he installed it, ran DiscordChatExporter himself and exported to HTML "to mimic" how Bonnell's chats were produced ([Tr. 62:25–63:23](https://strawwaffle.dev/doe-v-bonnell/#p62l25-p63l23)). So he had little Discord experience before this case, but he did test the tool Bonnell used.

**Hashing.** Asked why hash values matter, he gave the section 3.2 thesis in its strongest form ([Tr. 66:8–20](https://strawwaffle.dev/doe-v-bonnell/#p66l8-p66l20)):

> "Because it's the only -- it's the only the tool that we have to authenticate and validate."

The example he gave right after that is correct, though. If an image hashed two years earlier is questioned, the other side will ask to check it: "Please run it again. And if we get that same hash value, we know we're dealing with the same set" ([Tr. 66:15–18](https://strawwaffle.dev/doe-v-bonnell/#p66l15-p66l18)). That is how hashes work (section 1.1). It is not the "value corresponding to today's date" claim from his declaration (section 3.1), which he didn't repeat. His closing summary made the same point ([Tr. 74:14–75:17](https://strawwaffle.dev/doe-v-bonnell/#p74l14-p75l17)): with no "digital fingerprint" of Bonnell's archive taken on the day he made it, "we have no way of validating, authenticating that source" if Bonnell is asked to pull more from it later. That is the narrower, defensible version: there is no stored value to compare a future re-export against. It still treats a hash as authentication, which section 1.2 explains it is not.

**The judge cut the metadata line short.** When counsel moved on from hashes, the judge asked whether any of the production came with metadata. Counsel said no, and she said ([Tr. 66:21–67:13](https://strawwaffle.dev/doe-v-bonnell/#p66l21-p67l13)):

> "So why don't we just go to -- is there stuff that he looked at and can make determinations about the spoliation issue? ... assume it was produced without metadata. We don't have metadata. ... We can't tell when it was created, if it was deleted, how it was shared. We know that."

She accepted the point that the production lacked metadata and asked for evidence of spoliation instead. That is the distinction section 4 draws.

**What he would need.** He said he expected "a standard load file" of native file, extracted text and metadata, and that the plaintiff produced hers that way ([Tr. 67:15–69:2](https://strawwaffle.dev/doe-v-bonnell/#p67l15-p69l2)). He agreed that a recipient can't supply messages the sender has deleted ("That's just the way it's architected"). Asked whether he could verify Bonnell's statement that his Redact archives "contain a true and correct copy of the Abbymc messages," he said the only way is to go to the archive itself: "We'd need the underlying archive itself," and it hasn't been produced ([Tr. 73:18–74:9](https://strawwaffle.dev/doe-v-bonnell/#p73l18-p74l9)). That is the limit section 2.3 describes: only someone with the whole archive can check it. What he asked for is native files, not hashes. Load files often carry per-document hashes, but as section 2.3 explains, those still come from the producing party's own collection.

**Exhibit E and the Drive links.** He said Exhibit E refers to about 22 files that weren't produced as far as he knows, lists two Google Drive links, and leaves out two more from April and May 2023 that he found in the initial production ([Tr. 69:16–70:11](https://strawwaffle.dev/doe-v-bonnell/#p69l16-p70l11)). The two November 3 links have no file names, which he said is "just masking what's there" ([Tr. 71:12–21](https://strawwaffle.dev/doe-v-bonnell/#p71l12-p71l21)). He could tell what the files showed only from how they were described when sent ([Tr. 71:22–72:6](https://strawwaffle.dev/doe-v-bonnell/#p71l22-p72l6)). He said there is no way to recover them "unless we had successful requests, a subpoena to Google somehow ... or there would be access to the defendant's systems" ([Tr. 72:7–11](https://strawwaffle.dev/doe-v-bonnell/#p72l7-p72l11)).

**File names and dates.** Asked about the defense argument that a 2023 date in a file name rules out a 2020 video, he said the naming convention looked like a Google Pixel phone's, that it "has no bearing on when the file was actually generated," and that names "can easily be changed" ([Tr. 70:12–22](https://strawwaffle.dev/doe-v-bonnell/#p70l12-p70l22)). A file can be uploaded to a Drive link years after it was recorded ([Tr. 70:23–71:1](https://strawwaffle.dev/doe-v-bonnell/#p70l23-p71l1)), and "a file name [can't] establish when a video was recorded" ([Tr. 76:4–7](https://strawwaffle.dev/doe-v-bonnell/#p76l4-p76l7)). That is correct, and it cuts both ways. A file name doesn't prove an old date any more than a new one.

**Cross-examination.** Brettler moved to strike the testimony because "It did not discuss spoliation at all." The judge said: "I'm not going to disregard it. I'm taking it for what it's worth" ([Tr. 76:14–18](https://strawwaffle.dev/doe-v-bonnell/#p76l14-p76l18)). Cross took four questions ([Tr. 77:2–16](https://strawwaffle.dev/doe-v-bonnell/#p77l2-p77l16)). Peña agreed he never imaged any of Bonnell's devices, including his cell phone and computers. Without that he has "no way of knowing one way or the other whether or not documents were ever destroyed" ("Related to -- yes, yes"). And Bonnell "also may not have destroyed documents and just did not produce them" ("That's correct").

### 5.3 Bonnell's testimony on collection

Under questioning by plaintiff's counsel, Bonnell agreed he used no forensic collection tools, that DiscordChatExporter generated no hash values, and that he prepared no acquisition logs ([Tr. 37:14–38:2](https://strawwaffle.dev/doe-v-bonnell/#p37l14-p38l2)). Asked whether he produced PDFs instead of native files, he said "If a PDF was produced, it would have been out of that underlying file" ([Tr. 38:3–13](https://strawwaffle.dev/doe-v-bonnell/#p38l3-p38l13)). He said he didn't use Discord's Data Package "Because the Discord data package won't show you previously removed messages and it won't show you the other side of the conversation, only the client or user requesting a particular backup" ([Tr. 38:14–23](https://strawwaffle.dev/doe-v-bonnell/#p38l14-p38l23)), which matches Discord's documentation (section 2.1). Some exports show one side because the other person's messages "might have been removed a long time ago" ([Tr. 22:1–7](https://strawwaffle.dev/doe-v-bonnell/#p22l1-p22l7)).

On Exhibit E, he agreed it leaves out the May 5, 2023 link and that he made "the spreadsheet of just the 23 links" by hand ([Tr. 33:25–34:5](https://strawwaffle.dev/doe-v-bonnell/#p33l25-p34l5)). He first said he used no AI, then corrected himself: "I might have asked ChatGPT to take both files and merge them together, but no content or anything was produced using AI" ([Tr. 34:6–18](https://strawwaffle.dev/doe-v-bonnell/#p34l6-p34l18)). He agreed he had said on a live stream that he was "artificially creating a file by reconstructing a lot of stuff" and that information was lost, and said the only loss was timestamps, meaning time zone and daylight-saving display, "nothing to do with the content of the messages themselves" ([Tr. 34:20–35:9](https://strawwaffle.dev/doe-v-bonnell/#p34l20-p35l9)).

On the Drive files: "The links themselves might be dead, but the underlying files could still exist" ([Tr. 36:6–10](https://strawwaffle.dev/doe-v-bonnell/#p36l6-p36l10)). He still has them, apart from possibly "a goofy image of a cat," and didn't produce them because they are explicit and, he said, not relevant. None of them show him with the plaintiff ([Tr. 45:25–46:24](https://strawwaffle.dev/doe-v-bonnell/#p45l25-p46l24)). He also hasn't produced the 20 media files listed in Exhibit E, which "should" still be in his possession ([Tr. 35:10–17](https://strawwaffle.dev/doe-v-bonnell/#p35l10-p35l17)). The counts vary through the hearing: Bonnell said 23 links and 20 files, Peña about 22 files, and plaintiff's counsel in argument "22 files -- actually, 26 files" ([Tr. 79:11–16](https://strawwaffle.dev/doe-v-bonnell/#p79l11-p79l16)).

On redact.dev, he said he still uses it ("so never" stopped), that it removes messages shown to others on Discord "but nothing from my computer personally," and that he usually has its archive feature on, so anything relevant "I would have had archived if I didn't make another copy of it first" ([Tr. 19:1–20:17](https://strawwaffle.dev/doe-v-bonnell/#p19l1-p20l17)). It "doesn't delete any local copies that I might have made" ([Tr. 22:19–23](https://strawwaffle.dev/doe-v-bonnell/#p22l19-p22l23)).

None of this is about hashing. It is about what Bonnell kept, what he removed from Discord and what he chose not to produce.

### 5.4 What the judge said

The judge did not rule: "I'm not ready to rule today" ([Tr. 99:17](https://strawwaffle.dev/doe-v-bonnell/#p99l17)). The transcript shows the following.

- **No purposeful deletion shown yet, but things not produced.** "I'm not sure, as we're sitting here today, that there's evidence that there was sort of a purposeful deletion for which spoliation sanctions or an instruction are warranted. ... But I'm also left with the impression that there's certainly relevant information that hasn't been produced" ([Tr. 81:7–19](https://strawwaffle.dev/doe-v-bonnell/#p81l7-p81l19)). She added that some of it "was produced but not in the format that would be typical or that even the magistrate would have required had this been argued as a motion to compel."
- **It should have been a motion to compel.** "This should have been a motion to compel" and the plaintiff "kind of, ran out of time" ([Tr. 80:15–25](https://strawwaffle.dev/doe-v-bonnell/#p80l15-p80l25)). She floated sending the dispute back to Magistrate Judge Torres and reopening discovery ([Tr. 84:15–19](https://strawwaffle.dev/doe-v-bonnell/#p84l15-p84l19)). At the close: "It's not a spoliation issue. It's more an issue of was this properly prosecuted" ([Tr. 98:18–99:2](https://strawwaffle.dev/doe-v-bonnell/#p98l18-p99l2)).
- **No neutral examiner.** "So that I'm not going to do ... there's not enough evidence for me to think that that would be required." Other remedies, she said, are a motion to compel or airing it to the jury ([Tr. 85:16–86:3](https://strawwaffle.dev/doe-v-bonnell/#p85l16-p86l3)). The case is about "the dissemination of particular videos of your client," not "everything that Mr. Bonnell he has in his computer" ([Tr. 86:4–12](https://strawwaffle.dev/doe-v-bonnell/#p86l4-p86l12)).
- **The jurisdiction argument.** "I don't like arguments that say, you know, we don't really think this lawsuit should be here, so we're just not going to give you the stuff." The defendant is "not entitled to, sort of, pick and choose" ([Tr. 93:16–94:3](https://strawwaffle.dev/doe-v-bonnell/#p93l16-p94l3)). She said she understood "that the answer to that is a motion to compel, not a spoliation issue" ([Tr. 94:11–12](https://strawwaffle.dev/doe-v-bonnell/#p94l11-p94l12)). She asked "how is it that Exhibit E could be irrelevant? How is it that the Google Drives are irrelevant?" ([Tr. 94:15–17](https://strawwaffle.dev/doe-v-bonnell/#p94l15-p94l17)). She questioned the relevance objection and pointed to a motion to compel, but she did not order production.
- **On Peña.** Brettler argued that the plaintiff hadn't brought a single witness on spoliation: "Their expert didn't even talk about spoliation." She answered ([Tr. 95:20–96:3](https://strawwaffle.dev/doe-v-bonnell/#p95l20-p96l3)):

  > "I know, because he can't because the argument is that the evidence that was produced wasn't produced with the metadata and it wasn't produced in a way in which he could conclusively say that things were deleted. They did bring forth evidence. Whether it's sufficient evidence is a different issue."

  So she treated the missing metadata as the reason Peña couldn't say more. She didn't treat it as a mark against him.
- **Credibility and the messages he didn't produce.** When Brettler argued that Abbymc's account can't defeat summary judgment because she hasn't produced the document, the judge answered that she "had no obligation to keep that," while Bonnell "has an obligation to produce then all of his communications with her," and that "a jury will then determine who's more credible" ([Tr. 91:3–92:3](https://strawwaffle.dev/doe-v-bonnell/#p91l3-p92l3)). It is the same line she drew throughout: the problem is material Bonnell should have and didn't produce.
- **Videos with the plaintiff.** Answering the judge's own questions, Bonnell said he still has videos of himself with the plaintiff and had not given them to his lawyers, because he hadn't sent them to anyone in "three or four years" ([Tr. 55:21–56:16](https://strawwaffle.dev/doe-v-bonnell/#p55l21-p56l16)). In argument Brettler said Bonnell "mis-testified" and that the videos were produced. The judge said she had asked the question herself and he had said no ([Tr. 89:15–90:9](https://strawwaffle.dev/doe-v-bonnell/#p89l15-p90l9)). This doesn't touch hashing, but she raised it twice in argument ([Tr. 79:17–19](https://strawwaffle.dev/doe-v-bonnell/#p79l17-p79l19), [Tr. 89:21–90:4](https://strawwaffle.dev/doe-v-bonnell/#p89l21-p90l4)).

### 5.5 What the hearing adds

The hearing didn't turn on hashing. The judge steered away from hashes and metadata almost as soon as they came up ("We know that"). She framed the dispute as material Bonnell still has and didn't produce, which is a motion-to-compel problem, and she doubted there was evidence of purposeful deletion. Peña's concession on cross, that without imaging a device he can't say whether anything was destroyed, is the plainest statement of the limit section 3.6 describes.

Two points come out in Peña's favor:

- Under oath he described hash verification correctly: re-run the algorithm and compare. The "today's date" error in section 3.1 sits in his written declaration and did not come up at the hearing. His oral claim was the narrower one, that no hash was recorded when Bonnell archived, so a future re-export can't be checked against it. That is true. It still overstates what a hash proves (sections 1.2 and 2.2).
- The judge's remark about him was not a dismissal. She said he couldn't conclude deletion because the production came without metadata, and that the plaintiff had brought evidence.

What still stands against him: his central sentence, that a hash is "the only tool that we have to authenticate and validate," is the claim section 3.2 rejects, and he repeated it in court. Nobody asked him about the mislabeled MD5 value (section 3.4), the `qoogle` OCR pattern (section 3.5), or applying his own standard to the Witness C screenshot (section 3.3).

What also stands from section 4 is the narrower complaint. Bonnell produced PDFs instead of native exports, and Peña testified that the native archive is what he would need.

---

## 6. Sources

**Court filings** (Doe v. Bonnell, 1:25-cv-20757, S.D. Fla.; [docket on CourtListener](https://www.courtlistener.com/docket/69650487/doe-v-bonnell/))

- [ECF 132-1](https://storage.courtlistener.com/recap/gov.uscourts.flsd.684111/gov.uscourts.flsd.684111.132.1.pdf), Bonnell declaration (Sept. 19, 2025)
- [ECF 132-6](https://storage.courtlistener.com/recap/gov.uscourts.flsd.684111/gov.uscourts.flsd.684111.132.6.pdf), Exhibit E, media log sent to Abbymc
- [ECF 132-7](https://storage.courtlistener.com/recap/gov.uscourts.flsd.684111/gov.uscourts.flsd.684111.132.7.pdf), Exhibit F, Peach chat log
- [ECF 139-1](https://storage.courtlistener.com/recap/gov.uscourts.flsd.684111/gov.uscourts.flsd.684111.139.1.pdf), Peña declaration (Oct. 3, 2025)
- [ECF 147-1](https://storage.courtlistener.com/recap/gov.uscourts.flsd.684111/gov.uscourts.flsd.684111.147.1.pdf), Peña amended declaration (Oct. 8, 2025), with Brettler letter
- [ECF 178](https://storage.courtlistener.com/recap/gov.uscourts.flsd.684111/gov.uscourts.flsd.684111.178.0.pdf), Bonnell reply
- [ECF 249-2](https://storage.courtlistener.com/recap/gov.uscourts.flsd.684111/gov.uscourts.flsd.684111.249.2.pdf), Peña expert report (dated Oct. 15, 2025; filed May 8, 2026; refiled as [ECF 293-2](https://storage.courtlistener.com/recap/gov.uscourts.flsd.684111/gov.uscourts.flsd.684111.293.2_5.pdf))
- [ECF 263-2](https://storage.courtlistener.com/recap/gov.uscourts.flsd.684111/gov.uscourts.flsd.684111.263.2.pdf), preservation demand (Jan. 22, 2025)
- [ECF 263-5](https://storage.courtlistener.com/recap/gov.uscourts.flsd.684111/gov.uscourts.flsd.684111.263.5.pdf), Peña declaration (May 18, 2026)
- [ECF 271](https://storage.courtlistener.com/recap/gov.uscourts.flsd.684111/gov.uscourts.flsd.684111.271.0_3.pdf), Bonnell opposition to sanctions
- [ECF 275](https://storage.courtlistener.com/recap/gov.uscourts.flsd.684111/gov.uscourts.flsd.684111.275.0.pdf), plaintiff's sanctions reply
- [ECF 285-1](https://storage.courtlistener.com/recap/gov.uscourts.flsd.684111/gov.uscourts.flsd.684111.285.1.pdf), Peña supplemental declaration (Aug. 17, 2026)
- [ECF 289](https://storage.courtlistener.com/recap/gov.uscourts.flsd.684111/gov.uscourts.flsd.684111.289.0_1.pdf), Bonnell objections to supplemental declarations
- [ECF 298](https://storage.courtlistener.com/recap/gov.uscourts.flsd.684111/gov.uscourts.flsd.684111.298.0_1.pdf), plaintiff's response to objections (stricken, ECF 301)
- [ECF 165](https://www.courtlistener.com/docket/69650487/doe-v-bonnell/), [301](https://www.courtlistener.com/docket/69650487/doe-v-bonnell/), [304](https://www.courtlistener.com/docket/69650487/doe-v-bonnell/), [306](https://www.courtlistener.com/docket/69650487/doe-v-bonnell/), [309](https://www.courtlistener.com/docket/69650487/doe-v-bonnell/): paperless orders and minute entry, text on the docket
- [ECF 310](https://storage.courtlistener.com/recap/gov.uscourts.flsd.684111/gov.uscourts.flsd.684111.310.0.pdf), defendant's admitted hearing exhibit D-1 (ECF 272-1)

**Hearing**

- [Transcript of the October 2, 2026 evidentiary hearing](https://strawwaffle.dev/doe-v-bonnell/), court reporter Mary Ann Casale (password required). Filed as [ECF 313](https://www.courtlistener.com/docket/69650487/doe-v-bonnell/).

**Standards and law**

- NIST CSRC Glossary: [hash value](https://csrc.nist.gov/glossary/term/hash_value), [cryptographic hash value](https://csrc.nist.gov/glossary/term/cryptographic_hash_value), [digital signature](https://csrc.nist.gov/glossary/term/digital_signature)
- [NIST SP 800-86, Guide to Integrating Forensic Techniques into Incident Response](https://nvlpubs.nist.gov/nistpubs/Legacy/SP/nistspecialpublication800-86.pdf) (2006), pp. 2-1, 4-8, C-2
- [NISTIR 8011 Vol. 3](https://nvlpubs.nist.gov/nistpubs/ir/2018/NIST.IR.8011-3.pdf) (2018), glossary
- [SWGDE, Best Practices for Acquiring Online Content, v1.1](https://www.swgde.org/21-f-001-2) (2024), §7.3
- [Federal Rule of Evidence 901](https://www.law.cornell.edu/rules/fre/rule_901)
- [Federal Rule of Evidence 902 and 2017 Committee Notes](https://www.law.cornell.edu/rules/fre/rule_902)
- [Federal Rule of Civil Procedure 26](https://www.law.cornell.edu/rules/frcp/rule_26)
- [Federal Rule of Civil Procedure 34 and 2006 Committee Note](https://www.law.cornell.edu/rules/frcp/rule_34)
- [18 U.S.C. § 2702](https://www.law.cornell.edu/uscode/text/18/2702) (Stored Communications Act)
- Crispin v. Christian Audigier, Inc., 717 F. Supp. 2d 965 (C.D. Cal. 2010) ([summary](https://jolt.law.harvard.edu/digest/crispin-v-christian-audigier-inc))

**Discord**

- [Discord Support, "Your Discord Data Package"](https://support.discord.com/hc/en-us/articles/360004957991-Your-Discord-Data-Package)
- [DiscordChatExporter README](https://github.com/Tyrrrz/DiscordChatExporter)

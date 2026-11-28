<div align="center">

# AUSHADH

### औषध

**The trust layer for India's pharmacy counters.**

Speech becomes a record. Every captured value has a source. Every recording decision leaves evidence.

**Voice first input · Deterministic checks · Local records · Verifiable history**

Built for the healthcare theme of **Build for Bharat / India Runs on Voice**.

[Start the bench](#start-the-bench) · [Follow a dispense](#follow-a-dispense) · [Explore the architecture](#inside-the-system) · [Inspect the evidence](#proof-with-the-working-attached)

</div>

## A counter that remembers

A pharmacy counter moves at the speed of a queue. A strip is opened, a batch is read, a prescription changes hands, and the next person is already waiting. The details that matter most can disappear between those movements. A bill may record the sale. It does not automatically preserve the spoken batch, the prescription comparison, the correction, or the reason a pharmacist paused.

Aushadh is built around that moment. It takes the dispensing information spoken at the counter and gives it structure: the medicine, its presentation, the batch, the expiry, and the quantity. The pharmacist can inspect where each parsed value came from, correct it explicitly, compare it with the prescription, and approve a record that can be printed, recalled, and checked later.

The ambition is a counter where the record is created alongside the work. The engineering commitment is narrower and measurable: **capture what was supplied, expose what is missing, and preserve the decision that followed.** Aushadh supplies the recording infrastructure. The pharmacist remains responsible for the dispensing decision.

> **The dispensing bench that refuses to guess.**
>
> Speak the details. Inspect the evidence. Put a traceable record behind the dispense.

This repository contains a working development prototype with a React interface, a local Fastify service, deterministic parsing and rules, SQLite persistence, PDF generation, register exports, and an independently verifiable audit chain.

## Follow a dispense

A sentence is the beginning of the workflow. It becomes a draft whose individual fields point back to the words that produced them. Prescription and pack details supply explicit human context. The rule engine then checks whether the recording requirements are satisfied, whether the medicine agrees with the recorded prescription, and whether the batch clears the expiry policy.

A missing expiry leaves a missing expiry. An ambiguous medicine name remains a choice for the pharmacist. An unexplained number stays visible. Recording waits until required details are resolved. Certain reviewable exceptions have an attributed override path with a reason and a second confirmation; expired stock and missing required values cannot pass through that path.

```mermaid
flowchart TD
    A["Speak or enter a dispense"] --> B["Capture the original words"]
    B --> C["Parse fields and attach source spans"]
    C --> D["Add prescription and actual pack details"]
    D --> E["Run deterministic recording checks"]
    E --> F{"What needs attention?"}
    F -->|Required detail missing or invalid| G["Ask for clarification or a fresh dictation"]
    G --> C
    F -->|Reviewable exception| H["Pharmacist supplies reason and confirms review"]
    F -->|Required checks complete| I["Approve the dispense"]
    H --> J["Server reconstructs and checks the request"]
    I --> J
    J --> K["Append the permanent ledger event"]
    K --> L["Create the label and register record"]
    K --> M["Make the batch traceable for recall"]

    classDef green fill:#eaf1df,stroke:#56724b,color:#243d2d;
    classDef amber fill:#fbf0dc,stroke:#b58d4b,color:#71512d;
    classDef dark fill:#214e3b,stroke:#214e3b,color:#fffef4;
    class A,B,C,D,K,L,M green;
    class F,G,H amber;
    class E,I,J dark;
```

## Three commitments at the center

### A value must have a source

Parsed values carry character spans into the original transcript. Catalog derived fields identify the catalog as their source. Human corrections carry their own source text and a reason, preserving the earlier value in the correction history. The interface makes these distinctions visible so that a clean looking field cannot borrow certainty from an unrelated part of the sentence.

The parser uses a deterministic grammar and a small medicine catalog. Identifier slots preserve digit sequences and leading zeroes. Quantity slots evaluate supported number expressions. A shared alias produces candidates for explicit selection. There is no model producing medicine names, quantities, dates, batch identifiers, or label directions.

### Missing information must remain missing

Required fields are gates. The system does not invent an expiry, assume a pack count, or fill a prescription reference from context that was never supplied. Unassigned numbers and conflicting values block recording. Fractional strips require a human entered pack count and an exact whole number of underlying units; the application does not silently round an intended quantity.

The distinction between an ordinary warning, a reviewable exception, and a hard block is part of the policy. Configuration cannot downgrade the severity floors that protect the recording invariants.

### A decision must leave enough evidence to be checked

A committed dispense preserves the parse, human context, selected medicine snapshot, evaluation time, policy hash, engine version, checks, and any permitted override. Replay uses these saved inputs to reproduce the recording decision with the supported evaluator version. A future evaluator change must retain the older evaluator if historical replay is to remain possible.

The browser displays the working. The local server owns the commit. A client supplied green verdict is never accepted as evidence that the checks passed.

## Inside the system

The system has a small set of responsibilities with explicit boundaries. Input adapters produce text. The core parser produces source linked candidates. A pure evaluator applies the recording policy. The local service validates and reconstructs a commit request before writing an event. Labels, registers, recalls, and verification views are built from the resulting record.

```mermaid
flowchart LR
    subgraph Input["At the counter"]
        A["Flow or OS dictation"]
        B["Browser microphone"]
        C["Keyboard or pasted text"]
        M["Local Whisper speech service"]
    end

    subgraph Console["React console"]
        D["Transcript and source inspection"]
        E["Prescription, pack review and corrections"]
    end

    subgraph Core["Local TypeScript service"]
        F["Deterministic parser"]
        G["Pure rule evaluator"]
        H["Commit reconstruction and validation"]
    end

    subgraph Evidence["Persistence and outputs"]
        I[("SQLite event ledger")]
        J["PDF labels and CSV registers"]
        K["Batch recall and day close"]
        L["Chain export and independent verification"]
    end

    A --> D
    B -->|Recorded audio| M
    M -->|Recognized text| D
    C --> D
    D --> F
    E --> G
    F --> G
    G --> H
    H --> I
    I --> J
    I --> K
    I --> L

    classDef green fill:#eef3e5,stroke:#7c9367,color:#29432f;
    classDef dark fill:#214e3b,stroke:#214e3b,color:#fffef4;
    class A,B,C,D,E,I,J,K,L green;
    class F,G,H dark;
```

React, TypeScript, and Vite power the console. Fastify exposes the loopback API. SQLite runs through Node's built in `node:sqlite` module, avoiding a separate database installer or native npm database addon. YAML holds the versioned policy configuration, while TypeScript implements the evaluated predicates. PDFKit renders the printable artifacts with a bundled Noto Sans Devanagari font. Double Metaphone and edit similarity support catalog search suggestions; those suggestions do not silently select an uncertain medicine.

The interface pairs deep aubergine surfaces with warm vermilion, dusty rose, and cream. Oversized Bricolage Grotesque typography and an original animated foil pack give the bench its own visual identity. Motion responds to the pointer and respects reduced motion preferences. Compact top navigation leaves room for the transcript, captured fields, review checks, and label. Unresolved checks remain visible, completed checks can be expanded, and prescription dialogs support keyboard focus and a direct path from the review panel. Fonts and application assets are served locally after installation.

## The commit is the boundary

Aushadh treats a saved dispense as an evidence event. Before accepting it, the server validates the raw request, parses the transcript and explicit corrections again, supplies its own evaluation time, and reruns the policy. If required checks remain unresolved, the write is refused. If an exception permits review, the operator and reason become part of the same permanent event.

Each logical commit also carries an idempotency key. A retry after a successful write returns the existing record instead of quietly creating another dispense. The event payload and its hash link are written together inside a SQLite transaction.

```mermaid
sequenceDiagram
    actor P as Pharmacist
    participant U as Counter console
    participant S as Local service
    participant R as Parser and rule engine
    participant D as SQLite ledger

    P->>U: Review captured values and approve
    U->>S: Raw words, human context, corrections, request key
    S->>D: Check for an existing request key
    alt The request already committed
        D-->>S: Return the original event
        S-->>U: Return the existing record
    else This is a new request
        S->>R: Reconstruct candidate and evaluate with server time
        R-->>S: Return checks, severity and policy hash
        alt Required checks remain unresolved
            S-->>U: Refuse commit and return clarification
        else All required gates are satisfied
            S->>D: Verify chain and begin transaction
            S->>D: Append payload, previous hash and new hash
            D-->>S: Commit the event
            S-->>U: Return record identity and audit reference
            U-->>P: Offer the saved record for printing
        end
    end
```

The API is exposed under `/api`. Parsing and evaluation use `/api/parse` and `/api/evaluate`; recording uses `/api/commit`. The register, recall, label, verification, and replay endpoints operate on saved events. Policy configuration is archived with each decision so that the original inputs and evaluation context remain inspectable.

## History that shows its working

Every event extends a SHA 256 chain. The genesis hash identifies the ledger format. Each subsequent hash depends on the canonical event payload and the previous hash. Changing one recorded value without recomputing the following links produces a divergence that the verifier can report.

Retraction follows the same principle. It appends a new event referencing the original dispense. The original remains in the register with its retraction status, and its label cannot be reissued as a current dispense.

```mermaid
flowchart LR
    G["Genesis hash"] --> A["Event 01: dispense<br/>Payload plus previous hash"]
    A --> B["Event 02: dispense<br/>Payload plus previous hash"]
    B --> C["Event 03: retract event 01<br/>Original event remains preserved"]
    C --> H["Current head hash"]
    H --> V["Export and independently verify"]
    H --> K["Keep a trusted checkpoint separately"]

    classDef green fill:#eef3e5,stroke:#7c9367,color:#29432f;
    classDef dark fill:#214e3b,stroke:#214e3b,color:#fffef4;
    class A,B,C,V,K green;
    class G,H dark;
```

This is tamper evident storage, with a precise limit. A person with complete filesystem access can replace an entire chain. Keep the current trusted head separately to detect a rewrite or a truncation to an earlier valid history. The application does not claim a digital signature, a remote timestamp authority, or protection against an administrator who controls both the ledger and its checkpoint.

## What leaves the counter

The primary artifact is a readable A5 dispensing record containing the medicine, captured quantity, batch, expiry, available prescription context, and audit reference. Hindi and English direction text comes from templates driven by human entered frequency, duration, and food relation. Missing directions are stated explicitly. No clinical dose is generated.

A compact 50 × 25 mm PDF provides a supplementary dispensing summary. It refers the reader to the full A5 record and the original pack, keeping the purpose of the small format honest. Physical printing uses the PDF viewer; printer success and actual thermal hardware behavior have not been validated.

The register projects committed events into rows that can be filtered and exported by schedule. H1 recording checks require patient name, prescriber name, and prescriber address. Schedule X checks require explicit retention and licence attestations, together with the required context. The app preserves the prescription reference; maintaining the actual prescription file remains the shop's responsibility.

Batch recall searches the exact recorded identifier and shows the matching dispenses, including retractions. Patient names appear only where they were captured. Day close summarizes committed records for the current day in India, including H1 entries, retractions, overrides, and an override rate review prompt. Neither screen invents inventory or counts abandoned drafts as completed work.

## Start the bench

The complete voice prototype runs with **Docker Compose**, including the local speech model, application and persistent records. No API key, paid account or separate database installation is required.

```sh
docker compose up --build -d
```

Open [the local counter](http://127.0.0.1:4310), select **Start dictation**, speak, then select **Stop listening**. Recorded audio is transcribed locally and its words automatically enter the parser and checks. Final spoken commands such as `day close` also execute through this path. The pharmacist still checks the pack and approves the record.

The first launch downloads dependencies and the English speech model. This needs internet and may take several minutes. The model cache and records use separate named volumes; subsequent transcription runs locally. Use `docker compose logs -f speech` to inspect first launch progress and `docker compose ps` to check health. `docker compose down` stops the services and preserves both volumes. If port 4310 is occupied, set `AUSHADH_PORT` to another local port before starting Compose.

The default `base.en` model supports English without promising an accuracy level. Hindi label output is separate from speech recognition. A multilingual model can be selected through `WHISPER_MODEL` in Compose, but its language and acoustic accuracy still require evaluation. Recordings are limited to 30 seconds and 8 MB, processed in memory and never saved as audio files. Recognition can make mistakes; inspect the source words before approval.

For a Node only development setup, install **Node.js 24 or newer**, including npm. This setup uses compatible local browser speech or separate Flow dictation unless `SPEECH_SERVICE_URL` points to the local speech service.

```sh
npm ci
npm run build
npm start
```

Open [the local counter](http://127.0.0.1:4310). On Windows, the included `START-AUSHADH.cmd` launcher can install dependencies, build the interface, and start the service. Keep its terminal open while using the application. Dependency installation and an optional browser speech pack download require internet; the installed core workflow runs locally.

For development, start the interface and API together:

```sh
npm run dev
```

Open [the development console](http://127.0.0.1:5173). Vite forwards `/api` requests to the local service on port 4310. If a port is already occupied, stop the existing service before starting another copy. If recording is blocked, resolve the clarification shown beside the draft.

## Take the first dispense through

The initial text is an explicitly marked example draft. It has not been saved to the register.

```text
amoxyclav six two five batch b four four seven one expiry march twenty eight one strip
```

Select **Add prescription & pack details** and enter an operator identity. For a synthetic demonstration, use prescription reference `DEMO001`, select **Amoxyclav 625 mg** as the prescribed medicine, and enter **10** units per strip as a synthetic pack example. In an actual review, the count must come from the pack in hand. Confirm the prescription was seen and the medicine presentation was checked.

Add patient and prescriber details where appropriate. Frequency, duration, food relation, and label language are explicit entries. When the required gates are complete, select **Approve & create label**, followed by **Open & print label**. The event is saved before the PDF is offered.

Open **Batch recall** and search `B4471` to find the record. Open **Audit trail** to recompute the chain, replay the saved decision, and export `chain.json` with a separate head checkpoint. From the register, a retraction appends an attributable event while preserving the original dispense.

The scenario selector also includes a missing expiry, a prescription mismatch, a Hinglish quantity, H1 requirements, and an expired batch. Expiry checks use the server clock, so a demonstration date that is acceptable today will eventually fall inside the configured horizon. That behavior is part of the policy.

## Voice belongs at the input

Wispr Flow can dictate directly into the focused transcript field. Aushadh accepts the text that arrives there through the same parser used for keyboard input. Flow's installation, availability, and privacy behavior are managed by that separate application. No private Flow API integration is claimed.

Under Docker Compose, the microphone uses `getUserMedia` and `MediaRecorder` to send recorded audio to the application on this computer. It is forwarded only to the private local speech service. Faster Whisper performs actual CPU transcription, then the existing parser and checks process the result. Stop the microphone to transcribe; this is recorded speech input rather than continuous streaming. Silence and transcription failures leave the previous text unchanged. This path uses no hosted speech API.

Without a configured local speech service, the browser microphone adapter requires support for `SpeechRecognition.available()` and explicitly requests `processLocally: true`. Where the browser offers a suitable language pack, **Install local speech pack** exposes the setup as a user action. Browser and language support vary. When local recognition cannot be established, the interface explains the limitation and leaves Flow, OS dictation, typing, and pasting available. It does not silently fall back to cloud recognition.

Submit `day close`, `recall B4471`, or `undo` through **Review words** or a final microphone transcript. Undo opens a retraction with identity and reason. For multiple items, separate them with `next` or `aur`, then review and record each item individually. Field corrections remain explicit and attributable; arbitrary conversation and acoustic pause segmentation are outside the implemented grammar.

The native browser recognition fallback is covered by tests with simulated recognition. Run `npm run test:voice` against a running Compose instance to exercise a synthetic recorded speech fixture through the browser microphone, real audio upload, actual local speech model and automatic batch capture. No recognition result or transcript is mocked in this check. Set `AUSHADH_URL` if the local app uses a different port. This is an engineering smoke check, not an evaluation of pharmacy acoustics, clinical suitability, Indian accents or separately installed dictation tools. Validate those on the intended device and in the intended environment.

## Proof with the working attached

The repository includes checks for the paths that give the product its meaning: source attribution, missing values, shared aliases, spoken corrections, identifier zeroes, prescription comparison, H1 context, expiry, permitted review, idempotent commits, retractions, PDF generation, and deliberate ledger tampering.

The latest recorded verification passed **39 core and API tests** and **eight browser workflows**. The bundled parser evaluation contains **200 synthetic utterances** and **1,200 expected field comparisons**. Its recorded result matched all 1,200 fields, emitted zero incorrect high confidence fields within that corpus, and reproduced **1,000 of 1,000** frozen input evaluations identically. The production build also passed, and the dependency audit reported zero known vulnerabilities at the time of that verification.

Those results describe the supplied fixtures and tested workflows. The corpus is synthetic and expanded from templates; it is not a measurement of field speech accuracy or clinical effectiveness. The frozen evaluation clock is recorded in the report. Dependency advisories can change after a run. The [generated evaluation report](eval/report.json) records the measured output and its limitations.

After installing dependencies, regenerate the checks with:

```sh
npm run check
npm run test:e2e
npm audit
```

Browser tests use an isolated temporary SQLite database on port 4311. On Windows they use the installed Microsoft Edge browser. The GitHub Actions workflow installs Chromium for its CI run. The complete browser recording workflow also checks that the installed application makes no external browser request along that path.

Generate synthetic sample artifacts without writing to the counter database:

```sh
npm run sample:artifacts
```

Verify an exported event chain independently:

```sh
node tools/verify.mjs path/to/chain.json
node tools/verify.mjs path/to/chain.json TRUSTED_HEAD_HASH
```

## Where the implementation lives

The console lives in `apps/console/src/`, including reusable interface components and the local speech adapter. The loopback API, persistence layer, artifact renderer, and configuration live in `apps/server/src/`. The reusable recording machinery lives in `packages/core/`: numeric normalization, catalog matching, parsing, pure rules, canonical hashing, and shared types.

The catalog and policy are ordinary versioned files in `data/master/` and `data/rules/`. The bundled Devanagari font and its licence are in `data/fonts/`. Sources and review requirements are summarized below. Explicit parser expectations and generated evaluation results live in `eval/`. Core, API, and browser checks live in `tests/`. The independent chain verifier and sample artifact generator live in `tools/`.

## Local ownership, explicit responsibility

The database defaults to `runtime/aushadh.db`. Runtime data, environment files, dependencies, and browser traces are excluded from Git. Set `AUSHADH_DATA_DIR` to an absolute directory to choose another storage location, or set `PORT` to change the loopback service port. The development proxy assumes port 4310 unless its configuration is also changed.

```powershell
$env:AUSHADH_DATA_DIR = 'D:\AushadhData'
$env:PORT = '4310'
npm start
```

The service binds to `127.0.0.1` and is intended for one trusted workstation. Operator names are attribution fields rather than authenticated identities. Captured patient information is stored as plaintext locally, and exports contain the details that were recorded. Stop the service before taking a simple file copy backup, or use suitable SQLite backup tooling; copying only the main database file while WAL writes are active is not a reliable backup procedure.

Policy changes belong in `data/rules/2026.11.1.yaml`. Evaluation logic changes require an engine version change and a plan for replaying earlier versions. A historical decision keeps its original inputs and configuration. A later policy edit does not rewrite the event that already happened.

## The boundary of the claim

Aushadh is a working engineering prototype. Its **40 catalog entries are all illustrative and unverified**. Schedule classifications, brand aliases, presentations, label wording, translations, and the operating workflow require professional review before use with actual patients. A pack review action records a human attestation; it does not transform the seed catalog into a professionally validated dataset.

Clinical diagnosis, prescribing, interaction advice, clinical dose limits, billing, inventory, cloud synchronization, authentication, encrypted storage, digital export signatures, a desktop installer, Bhashini integration, and direct ESC/POS printer control are outside this implementation. Physical printer output and live speech recognition have not been field validated. The project also makes no claim that the proposal's adoption, throughput, or health impact targets have been achieved.

The next credible step is a pharmacist reviewed catalog and workflow, followed by anonymized counter speech, device and printer checks, storage protection, and a tested backup policy.

## Build on the record

The repository is prepared for contribution with a lockfile, strict TypeScript configuration, regression tests, formatting rules, an evaluation harness, and GitHub Actions.

## Sources and licences

The recording policy references the [CDSCO consolidated Drugs Rules, 1945](https://cdsco.gov.in/opencms/resources/UploadCDSCOWeb/2022/drug_rules/Drugs%20Rules%2C%201945.pdf), including Rule 65(3)(h) for H1 recording and Rule 65(9) for prescription and Schedule X requirements. The referenced consolidation is hosted in the 2022 collection; current amendments and professional interpretation must be checked before operational use. The 90 day expiry horizon is a shop policy demonstration, not a statutory shelf life requirement. These references do not verify the individual seed catalog entries.

The code is released under the [MIT licence](LICENSE). The bundled Noto Sans Devanagari font retains the SIL Open Font License in [data/fonts/OFL.txt](data/fonts/OFL.txt). Bricolage Grotesque, Manrope, Lucide, and the installed dependencies retain their upstream licences and package notices.

**The ambition is a record that survives the rush at the counter. The commitment is to make its evidence inspectable.**

# Rules

Content rules for the event interpreter. Rules live in `content/rules.json`; each names its template
(`templates.json`) and the fields it matches on. The pipeline validates the whole set and ships it only
when every rule is valid; the interpreter then evaluates the shipped rules against each incoming event.

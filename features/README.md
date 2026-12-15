# Feature pipeline

The feature pipeline publishes the list of model features the edge serves. The metadata catalog
(`catalog/`) holds the columns of every table in each database, and decides which service principal
may read which database through `catalog/grants.sql`. The
feature builder (`builder/`) runs as `svc_feature_reader`, lists the columns of the `features` table
it can see, and writes them to a versioned feature file.

The edge loader (`edge/`) loads that file when an edge node starts, into a fixed table of
`max_features` slots allocated up front (`edge/config.json`) so that serving never allocates. Builder
options live in `builder/config.json`.

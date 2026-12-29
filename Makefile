PYTHON ?= python

.PHONY: test data-ecoli data-ecoli-graph data-ecoli-linear reproduce serve manifest train human-linear stage-e stage-f

test:
	npm test --prefix web
	npm run lint --prefix web
	$(PYTHON) -m unittest discover -s pipeline -p "test_*.py"

reproduce:
	$(PYTHON) pipeline/reproduce.py
	$(PYTHON) pipeline/data_manifest.py

data-ecoli:
	$(PYTHON) pipeline/ecoli_download.py
	$(PYTHON) pipeline/ecoli_genes.py

data-ecoli-graph:
	$(PYTHON) pipeline/ecoli_graph.py
	$(PYTHON) pipeline/ecoli_view.py

data-ecoli-linear:
	$(PYTHON) pipeline/ecoli_linear.py
	$(PYTHON) pipeline/ecoli_reconcile.py

serve:
	$(PYTHON) -m panloom serve --port 8088

manifest:
	$(PYTHON) pipeline/data_manifest.py

train:
	$(PYTHON) pipeline/ecoli_ml.py

stage-e:
	$(PYTHON) pipeline/stage_e.py

stage-f:
	$(PYTHON) pipeline/roundtrip.py
	npm run build --prefix web
	npm run e2e --prefix web

wave-probe:
	$(PYTHON) pipeline/wave_vcf_probe.py
	$(PYTHON) pipeline/remote_probe.py

wave-alleles:
	$(PYTHON) pipeline/wave_alleles.py

human-m2:
	$(PYTHON) pipeline/human_m2.py

human-linear:
	$(PYTHON) pipeline/hgsvc3.py

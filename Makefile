.PHONY: test data-ecoli data-ecoli-graph data-ecoli-linear reproduce serve manifest train human-linear stage-e stage-f

test:
	npm test --prefix web
	npm run lint --prefix web
	D:\Anaconda\python.exe -m unittest discover -s pipeline -p "test_*.py"

reproduce:
	D:\Anaconda\python.exe pipeline/reproduce.py
	D:\Anaconda\python.exe pipeline/data_manifest.py

data-ecoli:
	D:\Anaconda\python.exe pipeline/ecoli_download.py
	D:\Anaconda\python.exe pipeline/ecoli_genes.py

data-ecoli-graph:
	D:\Anaconda\python.exe pipeline/ecoli_graph.py
	D:\Anaconda\python.exe pipeline/ecoli_view.py

data-ecoli-linear:
	D:\Anaconda\python.exe pipeline/ecoli_linear.py
	D:\Anaconda\python.exe pipeline/ecoli_reconcile.py

serve:
	D:\Anaconda\python.exe -m panloom serve --port 8088

manifest:
	D:\Anaconda\python.exe pipeline/data_manifest.py

train:
	D:\Anaconda\python.exe pipeline/ecoli_ml.py

stage-e:
	D:\Anaconda\python.exe pipeline/stage_e.py

stage-f:
	D:\Anaconda\python.exe pipeline/roundtrip.py
	npm run build --prefix web
	npm run e2e --prefix web

wave-probe:
	D:\Anaconda\python.exe pipeline/wave_vcf_probe.py
	D:\Anaconda\python.exe pipeline/remote_probe.py

wave-alleles:
	D:\Anaconda\python.exe pipeline/wave_alleles.py

human-m2:
	D:\Anaconda\python.exe pipeline/human_m2.py

human-linear:
	D:\Anaconda\python.exe pipeline/hgsvc3.py

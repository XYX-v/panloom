.PHONY: test data-ecoli data-ecoli-graph

test:
	npm test --prefix web

data-ecoli:
	D:\Anaconda\python.exe pipeline/ecoli_download.py
	D:\Anaconda\python.exe pipeline/ecoli_genes.py

data-ecoli-graph:
	D:\Anaconda\python.exe pipeline/ecoli_graph.py
	D:\Anaconda\python.exe pipeline/ecoli_view.py
